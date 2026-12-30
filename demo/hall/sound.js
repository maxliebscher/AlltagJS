// A single contact per mechanism per visit. Never start or resume audio on
// page load, hover, camera motion or a muted operation.
export function sounds(button) {
  let context,muted=false
  const heard=new Set(),playing=new Set()
  const voices={pocketWatch:[.083,3800,.74],gearPair:[.19,860,.41],
    typewriter:[.117,1840,.65],balanceScale:[.34,2310,.92]}
  function play(name) {
    if (muted||heard.has(name)||!window.AudioContext) return
    heard.add(name)
    try {
      context??=new AudioContext()
      if (context.state==='suspended') context.resume().catch(()=>{})
      const [length,hz,ring]=voices[name],rate=context.sampleRate
      const buffer=context.createBuffer(1,Math.floor(rate*length),rate)
      const samples=buffer.getChannelData(0)
      for (let i=0;i<samples.length;i++) {
        const t=i/rate
        const local=name==='gearPair'?t%.058:name==='typewriter'&&t>.056?t-.056:t
        const tap=(Math.random()-.5)*Math.exp(-local*155)
        const body=Math.sin(local*hz*6.28)+.34*Math.sin(local*hz*9.73)
        samples[i]=.12*(tap*(2-ring)+ring*body*Math.exp(-local*18))*Math.exp(-4*t/length)
      }
      const source=context.createBufferSource()
      source.buffer=buffer
      source.connect(context.destination)
      playing.add(source)
      source.onended=()=>playing.delete(source)
      source.start()
    } catch {button.hidden=true}
  }
  button.hidden=!window.AudioContext
  button.onclick=()=>{
    muted=!muted
    button.setAttribute('aria-pressed',String(muted))
    button.title=muted?'Unmute sounds':'Mute sounds'
    button.setAttribute('aria-label',button.title)
    if (muted) for (const source of playing) source.stop()
  }
  return {play,dispose:()=>context?.close().catch(()=>{})}
}
