<script setup>
import { ref, computed, onMounted } from 'vue'
import { Play, Pause, StepBack, StepForward, Undo2, Redo2, Save, Diamond, Download, Trash2 } from 'lucide-vue-next'
import { SERVE_PRESETS } from '../../src/physics/serves'
import { launch } from '../../src/scene/strike'
import { makeStage, joints } from './stage.js'
import './style.css'

const host=ref(), ready=ref(false), busy=ref(false), playing=ref(false), original=ref(false)
// The saved sketch contains local rotations relative to the first rig.
const currentPendulum = 'pendulum_left_v2'
const options = SERVE_PRESETS.flatMap(s => s.id !== 'pendulum_left'
  ? [{ file:s.id, serve:s }]
  : [
      { file:currentPendulum, serve:s },
      { file:s.id, serve:{ ...s, ...launch(s.id,true), legacy:true, name:'Маятник · исходный эскиз' } },
    ])
const id=ref(currentPendulum), selected=ref('RightArm'), time=ref(680), step=ref(10), speed=ref(.25)
const keys=ref([]), undo=ref([]), redo=ref([]), show=ref(true), status=ref('Загрузка…'), dirty=ref(false)
const serve=computed(()=>options.find(s=>s.file===id.value).serve)
const here=computed(()=>keys.value.find(k=>k.ms===time.value))
const views={angle:'Объём', front:'Приём', side:'Сбоку', top:'Сверху', close:'Хват'}
const phases=[[0,'Старт'],[340,'Подброс'],[510,'Замах'],[680,'Контакт'],[865,'Проводка'],[1230,'Возврат']]
const end=1380
const zero=()=>Object.fromEntries(Object.keys(joints).map(n=>[n,[0,0,0]]))
const path=computed(()=>'serve-edits/'+id.value+'.json')
const axisNames=computed(()=>selected.value==='racket'?['Поворот X','Поворот Y','Поворот Z']:['Ось X','Ось Y','Ось Z'])
let stage, rev, previous, frame, last, position, documentBefore
function interpolate(ms) {
  const next=keys.value.find(k=>k.ms>=ms)
  if(next?.ms===ms) return next.angles
  const prev=keys.value.filter(k=>k.ms<ms).at(-1)
  const a=prev?.ms??0,b=next?.ms??end
  const u=(ms-a)/(b-a||1), f=u*u*(3-2*u)
  const result=zero()
  for(const name in result) result[name]=result[name].map((_,i)=>{
    const l=prev?.angles[name][i]??0, r=next?.angles[name][i]??0
    return +(l+(r-l)*f).toFixed(3)
  })
  return result
}
const angles=computed(()=>interpolate(time.value))
function draw() {
  if(!ready.value)return
  return stage.render(serve.value,time.value,original.value?zero():angles.value,selected.value,show.value&&!original.value&&!playing.value)
}
function stop(){playing.value=false;cancelAnimationFrame(frame)}
function seek(ms){stop();time.value=Math.max(0,Math.min(end,Math.round(ms)));draw()}
function tick(now) {
  position+=(now-last)*speed.value
  last=now
  time.value=Math.min(end,Math.round(position))
  if(time.value===end)stop()
  draw()
  if(playing.value)frame=requestAnimationFrame(tick)
}
function toggle(){
  if(playing.value){stop();draw();return}
  position=time.value===end?0:time.value
  last=performance.now();playing.value=true;frame=requestAnimationFrame(tick)
}
function select(name){stop();original.value=false;selected.value=name;draw()}
function compare(){original.value=!original.value;draw()}
const snapshot=()=>JSON.stringify(keys.value)
const draftKey=()=> 'pose-editor-v1/'+id.value
function remember(){
  dirty.value=snapshot()!==previous
  status.value=dirty.value?'Черновик в браузере':keys.value.length?'Сохранено в проекте':'Нет правок'
  try {
    if(dirty.value)localStorage.setItem(draftKey(),JSON.stringify({rev,keys:keys.value}))
    else localStorage.removeItem(draftKey())
  }catch{status.value='Сохрани в файл'}
}
function begin(name=selected.value){
  select(name)
  documentBefore=snapshot()
}
function finish(){
  if(documentBefore!=null && documentBefore!==snapshot()){
    undo.value=[...undo.value.slice(-39),documentBefore]
    redo.value=[]
    remember()
  }
  documentBefore=null
}
function edit(name,values,note){
  if(documentBefore==null)begin(name)
  if(!here.value){
    keys.value.push({ms:time.value,angles:JSON.parse(JSON.stringify(angles.value)),note:''})
    keys.value.sort((a,b)=>a.ms-b.ms)
  }
  if(values)here.value.angles[name]=values
  if(note!=null)here.value.note=note
  draw()
  remember()
}
function adjust(i,value){
  const v=angles.value[selected.value].slice()
  v[i]=Math.max(-180,Math.min(180,Number(value)||0))
  edit(selected.value,v)
}
function key(){begin();edit(selected.value);finish()}
function reset(){begin();edit(selected.value,[0,0,0]);finish()}
function remove(){begin();keys.value=keys.value.filter(k=>k.ms!==time.value);finish();draw()}
function restore(from,to){
  if(!from.length)return
  select(selected.value)
  to.push(snapshot());keys.value=JSON.parse(from.pop());remember();draw()
}
async function load(next) {
  stop();busy.value=true;original.value=false
  try{
    const res=await fetch('/pose-file/'+next)
    if(!res.ok)throw Error()
    const file=await res.json()
    id.value=next;rev=file.rev;keys.value=file.data?.keys?.map(({ms,note,angles})=>({ms,note,angles}))??[]
    previous=snapshot()
    undo.value=[];redo.value=[];documentBefore=null
    let draft
    try { draft=JSON.parse(localStorage.getItem(draftKey())||'null') } catch { draft=null }
    if(draft?.rev===rev)keys.value=draft.keys
    else if(draft) localStorage.setItem(draftKey()+'/backup', JSON.stringify(draft))
    remember();seek(680)
  }catch{status.value='Не удалось прочитать файл. Запусти npm run editor'}
  finally{busy.value=false}
}
function payload(){
  stop();original.value=false
  const frames=keys.value.map(k=>({
    ...k,
    base: stage.render(serve.value,k.ms,zero(),selected.value,false,true),
    world: stage.render(serve.value,k.ms,k.angles,selected.value,false,true),
  }))
  draw()
  return {version:1,serve:id.value,preset:serve.value.id,contactMs:680,units:'ms, local XYZ degrees relative to base pose, world metres',keys:frames}
}
async function save(){
  if(busy.value||!ready.value||!rev)return
  finish();busy.value=true;status.value='Запись…'
  try{
    const res=await fetch('/pose-file/'+id.value,{method:'POST',headers:{'Content-Type':'application/json','If-Match':rev},body:JSON.stringify(payload())})
    if(res.status===409){status.value='Файл изменён. Скачай копию и обнови страницу';return}
    if(!res.ok)throw Error()
    rev=(await res.json()).rev;previous=snapshot();remember();status.value='Сохранено в проекте'
  }catch{status.value='Ошибка записи. Скачай копию JSON'}
  finally{busy.value=false}
}
function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload(),null,2)],{type:'application/json'}))
  const a=document.createElement('a');a.href=url;a.download=id.value+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
onMounted(()=>{
  stage=makeStage(host.value,{ready(){ready.value=true;load(id.value)},begin,move:edit,end:finish})
  window.addEventListener('keydown',e=>{
    if(busy.value||!ready.value)return
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();save();return}
    if(e.target.matches('textarea,select,input[type=number]'))return
    if(e.target.matches('.axis input') && e.code!=='Space')return
    if(e.code==='Space'){e.preventDefault();toggle()}
    if(e.code==='ArrowRight'||e.code==='ArrowLeft'){
      e.preventDefault();seek(time.value+(e.code==='ArrowRight'?1:-1)*(e.shiftKey?1:step.value))
    }
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();restore(undo.value,redo.value)}
  })
})
</script>
<template>
<header>
  <div class="brand"><Diamond/> Редактор подач</div>
  <select aria-label="Подача" :value="id" :disabled="busy||!ready" @change="load($event.target.value)">
    <option v-for="s of options" :value="s.file">{{s.serve.name}}</option>
  </select>
  <span class="status" role="status" :class="{dirty}">{{status}}</span>
  <button title="Скачать JSON" aria-label="Скачать JSON" :disabled="!ready||busy" @click="download"><Download/></button>
  <button class="primary" :disabled="!ready||busy||!dirty" @click="save"><Save/> Сохранить в проект</button>
</header>
<main :inert="busy||!ready">
<section>
  <div class="stage" ref="host">
    <nav><button v-for="(label,n) in views" @click="stage.view(n)">{{label}}</button></nav>
    <div class="tag" v-if="original">Исходная анимация</div>
    <div class="hint">Тяни точку для правки · Фон — вращение · Колесо — масштаб · ПКМ — сдвиг</div>
  </div>
  <div class="transport">
    <div class="row">
      <button class="primary" aria-label="Пуск или пауза" @click="toggle"><Pause v-if="playing"/><Play v-else/></button>
      <button aria-label="Назад" @click="seek(time-step)"><StepBack/></button>
      <button aria-label="Вперёд" @click="seek(time+step)"><StepForward/></button>
      <strong>{{time}} мс</strong>
      <select aria-label="Шаг" v-model="step"><option v-for="v in [1,5,10,20,40]" :value="v">Шаг {{v}} мс</option></select>
      <select aria-label="Скорость" v-model="speed"><option v-for="v in [.05,.1,.25,.5,1]" :value="v">{{v}}×</option></select>
      <button class="push" :class="{on:original}" @click="compare">{{original?'К правкам':'Оригинал'}}</button>
    </div>
    <div class="timeline">
      <input type="range" min="0" :max="end" :value="time" aria-label="Время" @input="seek(+$event.target.value)">
      <button v-for="k in keys" :style="{left:k.ms/end*100+'%'}" :title="k.ms+' мс'" @click="seek(k.ms)">◆</button>
    </div>
    <div class="row phases"><button v-for="[ms,title] in phases" :class="{on:ms===time}" @click="seek(ms)">{{title}}</button></div>
  </div>
</section>
<aside>
  <div class="row"><b>Поза</b><label class="push"><input type="checkbox" v-model="show" @change="draw"> Точки</label>
    <button title="Отменить" :disabled="!undo.length" @click="restore(undo,redo)"><Undo2/></button>
    <button title="Повторить" :disabled="!redo.length" @click="restore(redo,undo)"><Redo2/></button>
  </div>
  <div class="joints"><button v-for="(label,n) in joints" :class="{on:n===selected}" @click="select(n)">{{label}}</button></div>
  <div class="row"><b>{{joints[selected]}}</b><button class="push" @click="reset">Сброс углов</button></div>
  <label v-for="(label,i) in axisNames" class="axis">{{label}}
    <input type="range" min="-180" max="180" step=".1" :value="angles[selected][i]" @pointerdown="begin()" @input="adjust(i,$event.target.value)" @change="finish" @pointerup="finish">
    <input type="number" min="-180" max="180" step="1" :value="+angles[selected][i].toFixed(1)" @change="adjust(i,$event.target.value);finish()">°
  </label>
  <div class="row keys"><button class="add" :disabled="!!here" @click="key"><Diamond/>{{here?'Кадр записан':'Добавить кадр'}}</button>
    <button :disabled="!here" title="Удалить кадр" @click="remove"><Trash2/></button>
  </div>
  <textarea placeholder="Что важно в этом кадре?" maxlength="1000" :value="here?.note??''" @input="edit(selected,null,$event.target.value)" @blur="finish"></textarea>
  <b>Ключевые кадры · {{keys.length}}</b>
  <div class="row chips"><button v-for="k in keys" :title="k.note" :class="{on:k.ms===time}" @click="seek(k.ms)">{{k.ms}} мс</button></div>
  <p>Правка создаёт ключ. Между ключами движение плавное. Чтобы ограничить правку, добавь исходные кадры по краям участка.</p>
  <p>Мяч движется по исходной траектории. Пробел — пауза, ← → — шаг, Shift + стрелка — 1 мс.</p>
  <code>{{path}}</code>
</aside>
</main>
</template>
