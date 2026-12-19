import * as T from "three";
import { inset, vectorPaths } from "./inset";
import { rings, type Provider } from "./terrain";
import type { Options } from "./config";
import type { Atlas } from "./atlas";
import { clamp, geo, rad, R, type Point } from "./timeline";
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
 uniform vec4 detailBounds;
 uniform float zoomScale,opacity,style,admin,rivers,lakes,clock,clouds,lights,ao;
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
 float depth=textureGrad(bathy,p,dx,dy).r;
 float sea=smoothstep(.01,.08,raw.b-max(raw.r,raw.g));
 float shore=smoothstep(.72,.985,depth);
 vec3 water=mix(ocean*(.56+.9*depth),vec3(.07,.67,.75),.7*shore);
 vec3 green=mix(land,vec3(.76,.72,.39),smoothstep(.19,.62,raw.r));
 vec3 base=mix(raw*1.12+.05,green*(.55+raw.g*1.6),.42);
 base=mix(base,raw*1.08,smoothstep(.35,.68,raw.r));
 vec3 color=mix(base,water,sea);
 if(style==1.) color=mix(raw,water*.6+raw*.38,sea);
 if(style==2.) color=mix(mix(land,base,.62),water,sea);
 if(style==3.) color=mix(land*(.8+raw.g*.5),water*.39+ocean*.48,sea);
 if(style==4.) color=mix(land,ocean,sea);
 if(style==5.) color=textureGrad(palette,p,dx,dy).rgb;
 float hydro=(mask.b>.55?lakes:rivers)*smoothstep(.009,.17,zoomScale);
 if(zoomScale<.24&&style<3.){
 float ridge=clamp((length(vWorld)-1.)*1800.,0.,1.);
 float grain=noise(p*vec2(18000.,9000.))*.075+noise(p*vec2(72000.,36000.))*.042;
 float relief=smoothstep(.04,.77,ridge);
 vec3 stone=mix(vec3(.48,.47,.38),vec3(.96,.97,.99),smoothstep(.8,1.,ridge));
 vec3 detail=mix(color,stone,.68*relief)+grain-.055;
 color=mix(color,detail,(1.-sea)*(1.-smoothstep(.035,.24,zoomScale)));
 }
 color=mix(color,ocean+vec3(.01,.17,.21),hydro*mask.b);
 color=mix(color,border,max(mask.g*opacity,mask.r*admin*.64*smoothstep(.04,.3,zoomScale)));
 if(zoomScale<.36){
 vec2 uv=(p-detailBounds.xy)*detailBounds.zw;
 uv.x-=round((uv.x-.5)/detailBounds.z)*detailBounds.z;
 vec4 detail=textureGrad(detailMap,uv,dx*detailBounds.zw,dy*detailBounds.zw);
 float fade=1.-smoothstep(.41,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
 color=mix(color,detail.rgb,fade*detail.a*(1.-smoothstep(.12,.36,zoomScale)));
 }
 vec3 eye=normalize(cameraPosition-vWorld);
 float edge=1.-clamp(dot(n,eye),0.,1.);
 vec3 normal=normalize(mix(n,normalize(vNormal),.82));
 float diffuse=clamp(dot(normal,lightDir),0.,1.);
 float shade=.56+.6*diffuse;
 color*=mix(shade,1.,style>=4.?.75:0.);
 color*=1.-ao*max(0.,dot(n,lightDir)-diffuse);
 if(clouds>0.){
 vec2 st=p*vec2(72.,60.)+vec2(clock*.05,0.);
 float cloud=.5*noise(st)+.3*noise(st*3.)+.2*noise(st*11.);
 color=mix(color,vec3(1.),clouds*smoothstep(.5,.8,cloud));
 }
 color=mix(color,vec3(.29,.64,.92),.69*pow(edge,3.))+vec3(.23,.33,.36)*pow(edge,19.);
 gl_FragColor=vec4(color,1.);
 }`;
export const sky = `
 varying vec2 uv0;
 uniform vec3 eye;
 uniform mat3 basis;
 uniform vec2 span;
 float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 void main(){
 vec2 p=(uv0-.5)*span;
 vec3 ray=basis*normalize(vec3(p,-1.));
 float d=max(0.,length(cross(eye,ray))-1.);
 vec3 col=vec3(.014,.028,.068)+vec3(.026,.05,.097)*(1.-uv0.y);
 for(int i=0;i<2;i++){
 vec2 grid=p*(i==0?180.:93.);
 float h=hash(floor(grid));
 col+=smoothstep(.975,1.,h)*exp(-dot(fract(grid)-.5,fract(grid)-.5)*75.)*(i==0?.45:.76);
 }
 col+=vec3(.02,.15,.36)*exp(-10.*d)+vec3(.12,.39,.73)*exp(-86.*d)+vec3(.37,.52,.62)*exp(-330.*d);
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
  const local = inset(data, shapes);
  const fills: string[] = [];
  const uniforms = {
    detailMap: { value: local.texture },
    detailBounds: { value: local.bounds },
    zoomScale: { value: 1 },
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
    g.setIndex(mesh.indices);
    g.setAttribute("position", pos);
    g.boundingSphere = new T.Sphere(new T.Vector3(), 1.1);
    return { g, pos, mesh };
  }
  const low = geometry(236, 120),
    high = geometry(416, 200);
  const object = new T.Mesh(
    low.g,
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
    time: number,
    normal: T.Vector3,
    east: T.Vector3,
    up: T.Vector3,
    distance: number,
    relief: Provider,
    quality: boolean,
  ) {
    const t = o.theme;
    const { g, pos, mesh } = quality ? high : low;
    mesh.update(normal, east, up, distance, relief, t.relief);
    object.geometry = g;
    pos.needsUpdate = true;
    g.computeVertexNormals();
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
  const countries = document.createElement("canvas").getContext("2d")!;
  function locate(p: Point) {
    const x = (p.lon / 360 + 0.5) * 4096,
      y = (0.5 - p.lat / 180) * 2048;
    const found = shapes.findIndex((shape) =>
      countries.isPointInPath(shape, x, y, "evenodd"),
    );
    const cc = data.nations[found]?.id;
    return cc && /^[A-Z]{2}$/.test(cc) ? cc : "";
  }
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
 vec2 delta=disc*amount*.003+direction*blur*(float(i)-6.)*.002;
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
