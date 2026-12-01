import type { Arena } from './index'

export const MAP_VERSION = 'ruinas-1'

export const arena: Arena = {
  boxes: [
    {x:0,y:-0.35,z:0,w:48,h:0.7,d:32,style:'ground'},
    {x:-24.25,y:2,z:0,w:0.5,h:4,d:32.5,style:'border'},
    {x:24.25,y:2,z:0,w:0.5,h:4,d:32.5,style:'border'},
    {x:0,y:2,z:-16.25,w:48,h:4,d:0.5,style:'border'},
    {x:0,y:2,z:16.25,w:48,h:4,d:0.5,style:'border'},
    {x:-2.9,y:0.42,z:9,w:2,h:0.84,d:3.8,style:'car'},
    {x:-2.9,y:1.04,z:8.85,w:1.62,h:0.48,d:1.88,style:'car-roof'},
    {x:2.8,y:0.42,z:-8,w:2,h:0.84,d:3.8,style:'car'},
    {x:2.8,y:1.04,z:-8.15,w:1.62,h:0.48,d:1.88,style:'car-roof'},
    {x:1.7,y:0.45,z:1.8,w:2.8,h:0.9,d:0.65,style:'barrier'},
    {x:-2.6,y:0.45,z:-1.7,w:2.8,h:0.9,d:0.65,style:'barrier'},
    {x:-6.8,y:0.48,z:1,w:0.96,h:0.96,d:0.96,style:'crate'},
    {x:7.2,y:0.48,z:-1,w:0.96,h:0.96,d:0.96,style:'crate'},
    {x:7.5,y:0.36,z:14,w:0.72,h:0.72,d:0.72,style:'crate'},
    {x:-7.5,y:0.36,z:-14,w:0.72,h:0.72,d:0.72,style:'crate'},
  ],
  ramps: [],
  spawns: [
    [-4.7,-13],[4.7,13],[11,0],[-11,0],
    [-19.5,-11],[19.5,11],[19.5,-11],[-19.5,11],
  ].map(([x,z])=>({x,y:0,z,yaw:Math.atan2(-x,z)})),
}

for (const side of [-1, 1] as const) {
  for (const block of [-1, 1] as const) {
    const z = block * 8.5
    arena.boxes.push(
      {x:side*17.7,y:2.0,z:z-3.06,w:0.46,h:4,d:4.48,style:'wall'},
      {x:side*17.7,y:2.0,z:z+3.06,w:0.46,h:4,d:4.48,style:'wall'},
      {x:side*17.7,y:.57,z,w:0.46,h:1.14,d:1.64,style:'window-sill'},
      {x:side*17.7,y:2.636,z,w:0.46,h:1.45,d:1.64,style:'wall'},
      {x:side*17.7,y:4.4,z:z+block*2.7,w:0.46,h:0.8,d:5.1,style:'wall'},
      {x:side*12.5,y:1.9,z:z+block*5.1,w:10,h:3.8,d:0.45,style:'wall'},
      {x:side*15.7,y:2.72,z,w:3.6,h:0.56,d:10,style:'floor'},
      {x:side*8.2,y:0.82,z:z+block*2.7,w:1.4,h:1.64,d:0.5,style:'wall'},
      {x:side*9.1,y:0.58,z:z-block*3.4,w:2.8,h:1.16,d:0.45,style:'wall'},
      {x:side*11.8,y:0.45,z:z+block*2.9,w:0.9,h:0.9,d:0.9,style:'crate'},
      {x:side*15.7,y:3.45,z:z-block*4.6,w:3.55,h:0.9,d:0.25,style:'railing'},
    )
    arena.ramps!.push({x:side*11.0,z,w:5.8,d:2.45,base:0,top:3,axis:'x',sign:side})
  }
}
export const MAP_BOXES = arena.boxes
export const MAP_RAMPS = arena.ramps!
export const SPAWNS = arena.spawns

