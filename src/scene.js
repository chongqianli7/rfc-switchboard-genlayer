const chamber=document.querySelector('#chamber')
const canvas=document.querySelector('#field')
const ctx=canvas.getContext('2d')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const sparks=Array.from({length:100},(_,i)=>{
  const phase=i*2.39996
  return [Math.cos(phase),Math.sin(phase),.015+(i%30)/100,i%3]
})
const palette=['#ff87d7','#ffa36a','#fddfee']
let mode='PROPOSED'
let flare=0
let frame=0
const redraw=()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h||!ctx)return
  const density=Math.min(devicePixelRatio,2)
  if(canvas.width!==Math.round(w*density)||canvas.height!==Math.round(h*density)){
    canvas.width=Math.round(w*density);canvas.height=Math.round(h*density)
  }
  ctx.setTransform(density,0,0,density,0,0)
  ctx.clearRect(0,0,w,h)
  for(const [x,y,r,i] of sparks){
    const spread=r+(motion.matches?0:Math.sin(frame/80+r*13)*.018)+flare*.17
    ctx.fillStyle=palette[i]
    ctx.globalAlpha=.28+r+flare*.3
    ctx.beginPath()
    ctx.arc(w*.5+x*w*spread,h*.5+y*h*spread,i===1?1.4:.9,0,Math.PI*2)
    ctx.fill()
  }
  ctx.globalAlpha=1
}
new ResizeObserver(redraw).observe(chamber)
chamber.addEventListener('pointermove',event=>{
  if(motion.matches)return
  const b=chamber.getBoundingClientRect()
  chamber.style.setProperty('--tilt-x',((event.clientX-b.left)/b.width-.5)*24+'deg')
  chamber.style.setProperty('--tilt-y',(.5-(event.clientY-b.top)/b.height)*20+'deg')
})
chamber.addEventListener('pointerleave',()=>{chamber.style.removeProperty('--tilt-x');chamber.style.removeProperty('--tilt-y')})
function tick(){
  if(!motion.matches&&!document.hidden){frame++;flare*=.95;redraw()}
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)
export function renderScene(ticket){
  const next=ticket?.status??'EMPTY'
  document.querySelector('#from').textContent=ticket?'RFC '+ticket.previous:'RFC —'
  document.querySelector('#to').textContent=ticket?'RFC '+ticket.candidate:'RFC —'
  document.querySelector('#chamber-status').textContent={APPLIED:'Reference switched',BLOCKED:'Reference held',PROPOSED:'Awaiting reviewer'}[next]??'Awaiting finalized record'
  chamber.dataset.status=next
  if(next!==mode&&next==='APPLIED')flare=1
  mode=next;redraw()
}
