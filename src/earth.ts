import { perf } from "./perf";
import * as T from "three";
import { countryLookup } from "./countries";
import { highlightMask } from "./highlight";
import { inset, vectorPaths } from "./inset";
import { rings, updateNormals, type Provider } from "./terrain";
import type { Options } from "./config";
import type { Atlas } from "./atlas";
import { clamp, rad, R, type Point } from "./timeline";
export class Relief {
  constructor(public samples: Uint16Array) {}
  sample(p: Point) {
    const merc = this.samples.length === 2048 * 2048;
    const w = merc ? 2048 : 2880,
      h = merc ? 2048 : 1440;
    const x = (p.lon / 360 + 0.5) * w - 0.5,
      y = clamp(
        (merc
          ? 0.5 -
            Math.asinh(Math.tan(clamp(p.lat, -85, 85) * rad)) / (2 * Math.PI)
          : 0.5 - p.lat / 180) *
          h -
          0.5,
        0,
        h - 1,
      );
    const i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j;
    const row = (j: number) =>
      this.samples[j * w + ((i + w) % w)] * (1 - a) +
      this.samples[j * w + ((i + 1) % w)] * a;
    return (row(j) * (1 - b) + row(Math.min(j + 1, h - 1)) * b) / 1000 / R;
  }
}
export const vertex = `
 varying vec3 vWorld;
 varying vec3 vNormal;
 void main(){
 vWorld=position;
 vNormal=normal;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 }`;
export const fragment = `
 varying vec3 vWorld;
 varying vec3 vNormal;
 uniform sampler2D world;
 uniform vec3 lightDir;
 uniform vec3 ocean,land,border;
 uniform sampler2D bathy,atlas,palette,detailMap;
 uniform vec4 detailBounds,highlightBounds;
 uniform sampler2D highlight;
 uniform vec3 accent;
 uniform float strength;
 uniform float zoomScale,opacity,style,admin,rivers,lakes,clock,clouds,lights,ao,gain;
 float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 float noise(vec2 p){
 vec2 a=floor(p),b=smoothstep(0.,1.,fract(p));
 return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
 }
 const float pi=3.14159265;
 void main(){
 vec3 n=normalize(vWorld);
 vec2 p=vec2(atan(n.x,n.z)/(2.*pi)+.5,.5+asin(clamp(n.y,-1.,1.))/pi);
 vec2 dx=dFdx(p),dy=dFdy(p);
 dx.x-=round(dx.x);dy.x-=round(dy.x);
 vec3 raw=textureGrad(world,p,dx,dy).rgb;
 vec3 mask=textureGrad(atlas,p,dx,dy).rgb;
 float depth=textureLod(bathy,p,2.4).r;
 float sea=smoothstep(.012,.065,raw.b-max(raw.r,raw.g));
 float shore=smoothstep(.53,.9,depth);
 vec3 water=mix(ocean*(.67+.64*depth),vec3(.075,.59,.65),.74*shore);
 float sand=smoothstep(.0,.125,raw.r-raw.g)*smoothstep(.19,.55,raw.r);
 vec3 green=land*(.46+raw.g*1.84);
 vec3 base=mix(green,raw*vec3(1.12,1.,.82)+vec3(.025,.01,.0),sand);
 base=mix(base,raw,smoothstep(.35,.7,raw.b));
 base=mix(base,raw,.32);
 vec3 color=mix(base,water,sea);
 if(style==1.) color=mix(raw,water*.6+raw*.38,sea);
 if(style==2.) color=mix(mix(land,base,.62),water,sea);
 if(style==3.) color=mix(land*(.8+raw.g*.5),water*.39+ocean*.48,sea);
 if(style==4.) color=mix(land,ocean,sea);
 if(style==5.) color=textureGrad(palette,p,dx,dy).rgb;
 float hydro=(mask.b>.55?lakes:rivers)*smoothstep(.009,.17,zoomScale);
 if(style<3.){
 float height=max(0.,length(vWorld)-1.)*6371./max(.01,gain);
 float grain=.06*(noise(p*vec2(180000.,90000.))-.5)+noise(p*vec2(18000.,9000.))*.10+noise(p*vec2(72000.,36000.))*.065-.0825;
 float alpine=height+grain*3.+1.9*abs(n.y);
 float close=1.-smoothstep(.04,.65,zoomScale);
 vec3 rock=mix(vec3(.40,.44,.255),vec3(.54,.46,.36),smoothstep(2.4,4.4,alpine));
 vec3 detail=mix(color,rock,close*.82*smoothstep(1.7,3.8,alpine))+grain*close;
 if(zoomScale<.08){
   // Thin bands of exposed rock break up the smooth elevation grid.
   float slope=1.-clamp(dot(n,normalize(vNormal)),0.,1.);
   float strata=noise(vec2(p.x*135000.,height*58.+grain*3.));
   float exposed=smoothstep(.04,.52,slope+grain);
   float micro=noise(p*vec2(880000.,440000.))-.5;
   vec3 shale=mix(vec3(.29,.25,.19),vec3(.69,.66,.55),strata);
   detail=mix(detail,mix(detail,shale,.46*exposed)+.115*micro+grain*.46,1.-smoothstep(.016,.08,zoomScale));
 }
 float snow=smoothstep(4.37,5.25,alpine)*mix(.2,1.,max(close,smoothstep(5.5,6.65,alpine)));
 color=mix(color,mix(detail,vec3(.94,.96,1.),snow),1.-sea);
 }
 color=mix(color,ocean+vec3(.01,.17,.21),hydro*mask.b);
 color=mix(color,border,max(mask.g*opacity,mask.r*admin*.64*smoothstep(.04,.3,zoomScale)) *smoothstep(.12,.38,zoomScale));
 if(zoomScale<.36){
 vec2 uv=(p-detailBounds.xy)*detailBounds.zw;
 uv.x-=round((uv.x-.5)/detailBounds.z)*detailBounds.z;
 vec4 detail=textureGrad(detailMap,uv,dx*detailBounds.zw,dy*detailBounds.zw);
 float fade=1.-smoothstep(.41,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
 color=mix(color,detail.rgb,fade*detail.a*(1.-smoothstep(.12,.36,zoomScale)));
 }
 vec3 eye=normalize(cameraPosition-vWorld);
 float edge=1.-clamp(dot(n,eye),0.,1.);
 vec3 normal=normalize(mix(n,normalize(vNormal),mix(.81,2.35,smoothstep(.035,.4,zoomScale))));
 float diffuse=clamp(dot(normal,lightDir),0.,1.);
 vec3 shade=vec3(.43,.5,.63)+vec3(.83,.72,.55)*diffuse;
 color*=mix(shade,vec3(1.),style>=4.?.75:sea*.32);
 color*=1.-ao*max(0.,dot(n,lightDir)-diffuse);
 if(clouds>0.){
 vec2 st=p*vec2(72.,60.)+vec2(clock*.05,0.);
 float cloud=.5*noise(st)+.3*noise(st*3.)+.2*noise(st*11.);
 color=mix(color,vec3(1.),clouds*smoothstep(.5,.8,cloud));
 }
 if(strength>0.){
   vec2 uv=(p-highlightBounds.xy)*highlightBounds.zw;
   uv.x-=round((uv.x-.5)/highlightBounds.z)*highlightBounds.z;
   vec3 ink=textureGrad(highlight,uv,dx*highlightBounds.zw,dy*highlightBounds.zw).rgb;
   if(max(abs(uv.x-.5),abs(uv.y-.5))<=.5){
     color=mix(color,accent,.41*strength*ink.r);
     color+=accent*ink.b*.34*strength;
     color=mix(color,vec3(1.,.96,.78),strength*smoothstep(.03,.78,ink.g));
   }
 }
 color=mix(color,vec3(.44,.69,.87),.48*pow(edge,2.6))+vec3(.27,.39,.42)*pow(edge,26.);
 gl_FragColor=vec4(color,1.);
 }`;
export const sky = `
 varying vec2 uv0;
 uniform vec3 eye;
 uniform mat3 basis;
 uniform vec2 span,shift;
 float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 void main(){
 vec2 p=(uv0-.5+shift)*span;
 vec3 ray=basis*normalize(vec3(p,-1.));
 float d=max(0.,length(cross(eye,ray))-1.);
 vec3 col=vec3(.014,.028,.068)+vec3(.026,.05,.097)*(1.-uv0.y);
 for(int i=0;i<2;i++){
 vec2 grid=p*(i==0?180.:93.);
 float h=hash(floor(grid));
 col+=smoothstep(.975,1.,h)*exp(-dot(fract(grid)-.5,fract(grid)-.5)*75.)*(i==0?.45:.76);
 }
 col+=vec3(.025,.12,.23)*exp(-14.*d)+vec3(.12,.3,.49)*exp(-122.*d)+vec3(.41,.6,.72)*exp(-380.*d);
 gl_FragColor=vec4(col,1.);
 }`;
export const quad = `varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`;
export function rgb(s: string) {
  return new T.Color(s).convertLinearToSRGB();
}
export function earth(texture: T.Texture, depth: T.Texture, data: Atlas) {
  const atlas = new T.Texture(data.bitmap);
  atlas.needsUpdate = true;
  for (const t of [texture, depth, atlas]) {
    t.wrapS = T.RepeatWrapping;
    t.anisotropy = 8;
  }
  const political = document.createElement("canvas");
  const palette = new T.CanvasTexture(political);
  palette.wrapS = T.RepeatWrapping;
  palette.anisotropy = 8;
  const shapes = vectorPaths(data.nations.map((n) => n.paths));
  const mask = highlightMask(data.nations, shapes);
  const local = inset(data, shapes);
  const fills: string[] = [];
  const uniforms = {
    highlight: { value: mask.texture },
    highlightBounds: { value: mask.bounds },
    strength: { value: 0 },
    accent: { value: rgb("#fff") },
    detailMap: { value: local.texture },
    detailBounds: { value: local.bounds },
    zoomScale: { value: 1 },
    gain: { value: 1 },
    world: { value: texture },
    atlas: { value: atlas },
    palette: { value: palette },
    bathy: { value: depth },
    lightDir: { value: new T.Vector3() },
    ocean: { value: rgb("#094576") },
    land: { value: rgb("#629948") },
    border: { value: rgb("#ffffff") },
    style: { value: 0 },
    opacity: { value: 0 },
    admin: { value: 0 },
    lakes: { value: 0 },
    rivers: { value: 0 },
    clock: { value: 0 },
    clouds: { value: 0 },
    lights: { value: 0 },
    ao: { value: 0 },
  };
  function geometry(cols: number, rows: number) {
    const mesh = rings(cols, rows);
    const g = new T.BufferGeometry();
    const pos = new T.BufferAttribute(mesh.array, 3);
    const normal = new T.BufferAttribute(mesh.normals, 3);
    g.setIndex(new T.BufferAttribute(mesh.indices, 1));
    g.setAttribute("normal", normal);
    g.setAttribute("position", pos);
    g.boundingSphere = new T.Sphere(new T.Vector3(), 1.1);
    return { g, pos, mesh, normal };
  }
  const high = geometry(416, 200);
  // Keep the original still/export grids. Only allocate a motion grid when used.
  const grids = new Map<number, ReturnType<typeof geometry>>();
  function grid(short: number, playback: boolean) {
    if (!playback && short >= 540) return high;
    const cols = !playback
      ? 236
      : short <= 540
        ? 128
        : short <= 720
          ? 160
          : short <= 900
            ? 200
            : 244;
    let entry = grids.get(cols);
    if (!entry) {
      entry = geometry(cols, playback ? cols / 2 : 120);
      grids.set(cols, entry);
    }
    return entry;
  }
  let previousShape = "",
    previousRelief: Provider | undefined;
  const object = new T.Mesh(
    high.g,
    new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms,
    }),
  );
  let last = "";
  function update(
    o: Options,
    visited: string[],
    highlights: string[],
    strength: number,
    time: number,
    normal: T.Vector3,
    east: T.Vector3,
    up: T.Vector3,
    distance: number,
    relief: Provider,
    short: number,
    playback: boolean,
  ) {
    const t = o.theme;
    uniforms.strength.value = strength;
    uniforms.accent.value.copy(rgb(t.visited));
    if (strength > 0) mask.update(highlights, normal, distance);
    const { g, pos, mesh, normal: normalAttribute } = grid(short, playback);
    const shape = [
      g.id,
      ...normal.toArray(),
      ...east.toArray(),
      ...up.toArray(),
      distance,
      t.relief,
    ].join();
    if (previousShape !== shape || previousRelief !== relief) {
      previousShape = shape;
      previousRelief = relief;
      uniforms.gain.value = t.relief;
      perf?.start("surface/relief sampling");
      mesh.update(normal, east, up, distance, relief, t.relief);
      perf?.end("surface/relief sampling");
      object.geometry = g;
      pos.needsUpdate = true;
      perf?.start("normals");
      updateNormals(mesh.array, mesh.indices, mesh.normals);
      normalAttribute.needsUpdate = true;
      perf?.end("normals");
    }
    uniforms.clock.value = time;
    for (const k of ["ocean", "land", "border"] as const)
      uniforms[k].value.copy(rgb(t[k]));
    for (const k of ["lights", "ao", "clouds", "style"] as const)
      uniforms[k].value = t[k];
    uniforms.zoomScale.value = distance;
    uniforms.opacity.value = o.borders ? t.outline * clamp(distance * 7) : 0;
    for (const k of ["admin", "lakes", "rivers"] as const)
      uniforms[k].value = +o[k];
    const key = JSON.stringify([
      t.land,
      t.visited,
      t.ocean,
      o.countries,
      visited,
    ]);
    if (t.style === 5 && key !== last) {
      last = key;
      if (political.width !== 4096) {
        palette.dispose();
        political.width = 4096;
        political.height = 2048;
      }
      const ctx = political.getContext("2d")!;
      ctx.fillStyle = t.ocean;
      ctx.fillRect(0, 0, 4096, 2048);
      data.nations.forEach(({ id }, i) => {
        const c = new T.Color(
          o.countries[id] ?? (visited.includes(id) ? t.visited : t.land),
        );
        if (!visited.includes(id) && !o.countries[id])
          c.offsetHSL(
            (((i * 37) % 15) - 7) * 0.033,
            0.06,
            (((i * 31) % 13) - 6) * 0.022,
          );
        ctx.fillStyle = fills[i] = "#" + c.getHexString();
        ctx.fill(shapes[i], "evenodd");
      });
      palette.needsUpdate = true;
    }
    local.update(o, fills, normal, distance);
  }
  const locate = countryLookup(data.nations);
  return { object, uniforms, update, locate };
}
export const post = `
 varying vec2 uv0;
 uniform sampler2D frame,depth;
 uniform vec2 texel,direction;
 uniform float focus,tilt,blur,vignette,bloom,ao;
 void main(){
 vec2 uv=uv0;
 float d=texture2D(depth,uv).r;
 float center=texture2D(depth,vec2(.5)).r;
 float amount=focus*smoothstep(.003,.042,abs(d-center))+tilt*smoothstep(.075,.5,abs(uv.y-.5));
 vec3 c=texture2D(frame,uv).rgb;
 vec3 sum=c;
 float occ=0.;
 vec3 halo=vec3(0.);
 for(int i=1;i<=12;i++){
 float a=float(i)*2.39996;
 vec2 disc=vec2(cos(a),sin(a))*sqrt(float(i));
 vec2 delta=disc*amount*.00155+direction*blur*(float(i)-6.)*.002;
 if(amount+blur>0.)sum+=texture2D(frame,uv+delta).rgb;
 if(bloom>0.)halo+=max(texture2D(frame,uv+disc*texel*2.).rgb-.78,0.);
 if(ao>0.){
 float gap=d-texture2D(depth,uv+disc*texel*2.).r;
 occ+=smoothstep(.00004,.00042,gap)*(1.-smoothstep(.001,.004,gap));
 }
 }
 if(amount+blur>0.)c=sum/13.;
 if(d<1.)c*=1.-ao*occ/24.;
 c+=halo*bloom/12.;
 c*=1.-vignette*dot(uv-.5,uv-.5);
 gl_FragColor=vec4(c,1.);
 gl_FragDepth=d;
 }`;
