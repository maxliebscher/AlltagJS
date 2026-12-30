// User-invoked GPU run. The exporter and checks never launch Blender.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { exportView, options } from './export.mjs'

const args = options(process.argv.slice(2),true)
const {directory,file} = exportView(args)
const flags = []
if (args.range) flags.push('--range',...args.range.map(String))
if (args.samples) flags.push('--samples',String(args.samples))
const result = spawnSync(process.env.BLENDER || 'blender',[
  '-b','--factory-startup','--python-exit-code','1','-P',join(directory,'cycles_renderer.py'),
  '--',directory,args.frames ?? file,...flags
],{stdio:'inherit',windowsHide:true})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
