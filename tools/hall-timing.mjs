// Installed only by the owner-operated photographer. This function is
// serialized into the page, so it has no dependencies on the Node scope.
export function installTiming() {
  window.traceHall=renderer=>{
    const gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const frames=[],inputs=[],tasks=[],queries=[],restore=[]
    const now=()=>performance.now()
    const startup={}
    let phase='loader',current=null,enabled=true
    const observer=new PerformanceObserver(entries=>{
      for (const e of entries.getEntries()) tasks.push({type:e.entryType,start:e.startTime,ms:e.duration,
        scripts:e.scripts?.map(s=>[s.sourceFunctionName,s.duration])})
    })
    const entryTypes=['longtask','long-animation-frame'].filter(k=>PerformanceObserver.supportedEntryTypes.includes(k))
    if (entryTypes.length) observer.observe({entryTypes})

    function measure(target,methods,group) {
      for (const fn of methods) {
        const original=target[fn]
        if (!original) continue
        target[fn]=function(...args) {
          const start=now()
          try {return original.apply(this,args)}
          finally {
            const row=current??startup
            row[group]=(row[group]||0)+now()-start
            const calls=group.slice(0,-2)+'Calls'
            row[calls]=(row[calls]||0)+1
          }
        }
        restore.push(()=>{target[fn]=original})
      }
    }
    measure(gl,['compileShader','linkProgram','getProgramParameter','getShaderParameter'],'programMs')
    measure(gl,['texImage2D','texSubImage2D','texStorage2D','generateMipmap'],'textureMs')
    measure(gl,['bufferData','bufferSubData'],'bufferMs')
    measure(renderer.shadowMap,['render'],'shadowMs')

    const controller=new AbortController()
    // Capture before the hall listener. Install the bubble listener on the
    // first phase change, after the application's keyboard handler.
    const events=['pointerdown','pointerup','keydown']
    const pending=new WeakMap()
    for (const type of events) addEventListener(type,event=>{
      const start=now(),entry={type,phase,start,queueMs:start-event.timeStamp}
      inputs.push(entry)
      pending.set(event,entry)
    },{capture:true,signal:controller.signal})
    function bubble(event) {
      const row=pending.get(event)
      if (row) row.handlerMs=now()-row.start
    }

    // Only read completed queries. Neither the motion nor the loader waits
    // for a query. Drain the last few frames after the camera benchmark.
    function collect(final) {
      const disjoint=timer&&gl.getParameter(timer.GPU_DISJOINT_EXT)
      while (queries.length) {
        const [q,row]=queries[0]
        if (!disjoint&&gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)) row.gpuMs=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6
        else if (!disjoint&&!final) break
        gl.deleteQuery(q)
        queries.shift()
      }
    }
    return {
      phase(name) {
        if (phase==='loader') for (const type of events) addEventListener(type,bubble,{signal:controller.signal})
        phase=name
        collect(false)
      },
      begin(frame,view) {
        if (!enabled) return
        const start=now(),n=renderer.info.programs.length
        current={phase,view,...frame,start:frame?.start??start,updateMs:frame?start-frame.start:0,
          shadow:renderer.shadowMap.needsUpdate}
        const q=timer?gl.createQuery():null
        if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
        return ()=>{
          if (q) {gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push([q,current])}
          current.end=now()
          current.renderMs=current.end-start
          current.newPrograms=renderer.info.programs.length-n
          frames.push(current)
          current=null
        }
      },
      async gpuTimes(name) {
        for (let i=0;queries.length&&i<60;i++) {
          await new Promise(resolve=>requestAnimationFrame(resolve))
          collect(false)
        }
        return frames.filter(f=>f.phase===name).map(f=>f.gpuMs)
      },
      finish() {
        enabled=false
        collect(true)
        controller.abort()
        observer.disconnect()
        for (const undo of restore) undo()
        return {startup,frames,inputs,tasks}
      }
    }
  }
}

// Keep raw intervals in the report. An interval describes the work of the
// *previous* frame and the wait for the next callback, not the next draw.
export function timingReport({startup,frames,inputs,tasks}) {
  const phases={},gaps=[]
  const metrics=['interval','updateMs','renderMs','shadowMs','textureMs','bufferMs','programMs','gpuMs']
  for (const [i,row] of frames.entries()) {
    const p=phases[row.phase]??={frames:0,newPrograms:0,shadows:0,max:{}}
    p.frames++
    p.newPrograms+=row.newPrograms
    p.shadows+=Number(row.shadow)
    for (const key of metrics) if (row[key]!=null) p.max[key]=Math.max(p.max[key]??0,row[key])
    const previous=frames[i-1]
    if (row.interval>100&&previous) {
      const waitMs=row.start-previous.end
      gaps.push({phase:row.phase,frame:i,interval:row.interval,waitMs,previous,rafLagMs:row.start-row.raf,
        tasks:tasks.filter(t=>t.start<row.start&&t.start+t.ms>previous.start)})
    }
  }
  for (const input of inputs) {
    const first=frames.find(r=>r.phase===input.phase&&r.start>=input.start)
    if (first) input.submittedMs=first.end-input.start
  }
  return {startup,phases,gaps,inputs,tasks,frames}
}
