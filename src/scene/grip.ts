import { Vector3 } from 'three';

// Xbot right-hand space, metres. The shaft exits on the little finger side.
// Neither the racket transform nor the side under the index changes with spin.
const shaft = new Vector3(.57, 0, -.82).normalize();
const face = new Vector3(-.77, -.32, -.54).projectOnPlane(shaft).normalize();
const palm = new Vector3(-.084, -.026, 0);
export const grip = {
  palm, shaft, face,
  center: palm.clone().addScaledVector(shaft, -.115),
};

