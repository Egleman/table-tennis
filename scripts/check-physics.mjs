import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const load = path => vite.ssrLoadModule('/src/' + path + '.ts');
  const { SERVE_PRESETS, withSpinLevel } = await load('physics/serves');
  const { MAKE_SPIN_PRESETS } = await load('physics/makeSpin');
  const { bounceOnTable, simulateServeAndReturn: simulate, simulateMakeSpin } = await load('physics/simulation');
  const { BALL_RADIUS, NET_HEIGHT, TABLE_HALF_LENGTH, RUBBER_LIST, SERVE_TOSS_DURATION } = await load('physics/impact');
  const { strike } = await load('scene/strike');
  const near = (a,b,tol) => assert.ok(Math.abs(a-b) <= tol, a + ' expected near ' + b);
  const zero = { x: 0, y: 0, z: 0 };
  const block = { pitchDeg: 0, yawDeg: 0, forwardSpeed: 1.2, verticalBrush: 0, rubber: 'inverted' };

  // Inaba et al. (2017), example for a plastic ball with backspin.
  const bounce = bounceOnTable({ ...zero, y: -8/3.6, z: 21/3.6 }, { ...zero, x: -60*2*Math.PI });
  near(bounce.vel.z*3.6, 16.3, .15);
  near(bounce.vel.y*3.6, 7.7, .15);
  near(bounce.spin.x/(2*Math.PI), -44, .5);

  for (const base of SERVE_PRESETS) {
    let last = 0;
    for (const level of ['soft','normal','strong']) {
      const serve = withSpinLevel(base, level);
      const name = base.id + ' ' + level;
      const pose = strike(base.id, SERVE_TOSS_DURATION, false, level);
      const center = pose.racketCenter.addScaledVector(pose.racketNormal, BALL_RADIUS+.0055);
      for (const axis of ['x','y','z']) near(center[axis], serve.startPos[axis], 1e-6);
      assert.ok(serve.startPos.z <= -TABLE_HALF_LENGTH, name);
      const speed = Math.hypot(...Object.values(serve.startSpin));
      if (base.id !== 'nospin') assert.ok(speed > last, name);
      last = speed;
      const sim = simulate(serve, block);
      const { serverBounceTime: first, receiverBounceTime: second, contactTime: hit } = sim.events;
      assert.ok(first > SERVE_TOSS_DURATION && second > first && hit > second, name);
      assert.ok(sim.samples.find(s => s.pos.z === 0)?.pos.y > NET_HEIGHT + BALL_RADIUS, name);
      const fine = simulate(serve, block, {dt:.0005});
      near(hit, fine.events.contactTime, .0001);
      near(sim.contact.velAfter.x, fine.contact.velAfter.x, .002);
      for (const rubber of RUBBER_LIST) {
        const other = simulate(serve, {...block, rubber:rubber.id}, {skipToss:true});
        for (const axis of ["x","y","z"]) near(other.contact.velBefore[axis], sim.contact.velBefore[axis], 1e-8);
        assert.ok(Object.values(other.contact.velAfter).every(Number.isFinite), name);
      }
      if (['pendulum_left','reverse_pendulum'].includes(base.id)) {
        const ref = simulate(serve, block, {omitSidespinAtReturn:true});
        assert.deepEqual(ref.contact.pos, sim.contact.pos);
        assert.deepEqual(ref.contact.velBefore, sim.contact.velBefore);
        const sign = base.id === 'pendulum_left' ? 1 : -1;
        assert.ok(sign * (sim.contact.velAfter.x - ref.contact.velAfter.x) > 1, name);
        if (level === 'soft') {
          assert.equal(sim.outcome, 'in', name);
        } else {
          assert.equal(sim.outcome, sign > 0 ? 'wide_right' : 'wide_left', name);
          const corrected = simulate(serve, {...block, yawDeg: -18 * sign});
          assert.equal(corrected.outcome, 'in', name);
        }
      }
    }
  }
  const low = simulate({...SERVE_PRESETS[0], startPos:{...zero,y:.06,z:-.45},
    startVel:{...zero,y:-.5,z:4}, startSpin:zero}, block);
  assert.equal(low.outcome, 'net');
  assert.equal(low.contact, null);
  for (const preset of MAKE_SPIN_PRESETS) {
    const sim = simulateMakeSpin(preset.startPos, {...preset.config, rubber:'inverted'});
    assert.ok(sim.events.serverBounceTime > 0, preset.id);
    assert.equal(sim.outcome, 'in', preset.id);
  }
  console.log('OK: table bounce, net, ' + SERVE_PRESETS.length + ' serves × 3 levels × ' +
    RUBBER_LIST.length + ' rubbers, sidespin comparison, ' + MAKE_SPIN_PRESETS.length + ' Make Spin presets');
} finally {
  await vite.close();
}
