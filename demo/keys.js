// An anchor owns its shortcuts, a canvas does not. Match complete tag names
// and include the descendants of controls (for example an icon in a button).
const controls=new Set(['A','BUTTON','INPUT','SELECT','TEXTAREA'])
export function ownsKeys(event) {
  const target=event.target
  return event.defaultPrevented||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||
    target?.isContentEditable||controls.has(target?.tagName)||!!target?.closest?.('a,button,input,select,textarea')
}

export function hallKeys({route,press,escape,find}) {
  return event=>{
    if (event.key==='Escape'&&!event.isComposing) {
      if (!event.repeat) escape()
      return
    }
    if (ownsKeys(event)) return
    if (route.name==='hall') {
      if (event.key==='/') {event.preventDefault();find()}
      return
    }
    if (press(event.key)) event.preventDefault()
  }
}
