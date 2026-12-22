import * as T from "three";

type Raster = (ctx: CanvasRenderingContext2D) => void;

function texture(canvas: HTMLCanvasElement) {
  const map = new T.CanvasTexture(canvas);
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  map.premultiplyAlpha = true;
  return map;
}

// Keep recent labels across seeks. Trim after rendering so a busy frame can
// still use all its textures, even if it exceeds the retained pixel budget.
export class TextureCache {
  private entries = new Map<string, T.CanvasTexture>();
  private pixels = 0;
  constructor(private budget = 8 * 1024 * 1024) {}

  get(key: string) {
    const map = this.entries.get(key);
    if (map) {
      this.entries.delete(key);
      this.entries.set(key, map);
    }
    return map;
  }

  add(key: string, map: T.CanvasTexture) {
    this.entries.set(key, map);
    this.pixels += map.image.width * map.image.height;
  }

  trim(limit = this.budget) {
    for (const [key, map] of this.entries) {
      if (this.pixels <= limit) break;
      this.pixels -= map.image.width * map.image.height;
      this.entries.delete(key);
      map.dispose();
    }
  }
}

const transparent = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  premultipliedAlpha: true,
};

function sprite(screen: T.Vector2, geometry: T.PlaneGeometry) {
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      ...transparent,
      uniforms: {
        screenSize: { value: screen },
        rect: { value: new T.Vector4() },
        ink: { value: null as T.CanvasTexture | null },
        opacity: { value: 1 },
      },
      vertexShader: `
      uniform vec2 screenSize;
      uniform vec4 rect;
      varying vec2 coord;
      void main(){
        coord=uv;
        vec2 p=rect.xy+position.xy*vec2(1.,-1.)*rect.zw;
        gl_Position=vec4((2.*p/screenSize-1.)*vec2(1.,-1.),0.,1.);
      }`,
      fragmentShader: `
      uniform sampler2D ink;
      uniform float opacity;
      varying vec2 coord;
      void main(){ gl_FragColor=texture2D(ink,coord)*opacity; }`,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

// All values are in 720-short-side design pixels. A single instanced draw
// handles moving stop dots and landing rings. Lights use a separate layer.
function circles(scene: T.Scene, screen: T.Vector2, lights: boolean) {
  const geometry = new T.InstancedBufferGeometry();
  const plane = new T.PlaneGeometry(2, 2);
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.attributes.position);
  let items: T.InstancedBufferAttribute, scales: T.InstancedBufferAttribute;
  const color = new T.Color();
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      ...transparent,
      uniforms: { screenSize: { value: screen }, gold: { value: color } },
      vertexShader: `
      uniform vec2 screenSize;
      attribute vec4 item;
      attribute float factor;
      varying vec2 delta;
      varying vec3 style;
      void main(){
        style=vec3(item.zw,factor);
        delta=position.xy*vec2(1.,-1.)*(item.z+${lights ? "0." : "14."});
        gl_Position=vec4(((item.xy+delta)*2./screenSize-1.)*vec2(1.,-1.),0.,1.);
      }`,
      fragmentShader: `
      uniform vec3 gold;
      varying vec2 delta;
      varying vec3 style;
      void main(){
        float r=style.x, a=style.y, s=style.z;
        float d=length(delta);
        ${
          lights
            ? `
        float t=clamp(d/r,0.,1.);
        vec4 hot=vec4(1.,.925,.702,1.);
        vec4 warm=vec4(1.,.718,.298,.467);
        vec4 c=mix(hot,warm,min(1.,t/.26));
        c.a*=a*(1.-max(0.,t-.26)/.74);
        gl_FragColor=vec4(c.rgb*c.a,c.a);`
            : `
        float aa=max(.001, .5*fwidth(d));
        if(s<0.){
          float alpha=a*(1.-smoothstep(-aa,aa,abs(d-r)+1.9*s));
          gl_FragColor=vec4(gold*alpha,alpha);
        }else{
          float edge=1.-smoothstep(r+.85*s-aa,r+.85*s+aa,d);
          float inner=1.-smoothstep(r-.85*s-aa,r-.85*s+aa,d);
          float shadow=.65*a*(1.-smoothstep(-5.,5.,length(delta-vec2(0.,2.))-r));
          vec4 base=vec4(.02,.075,.15,1.)*shadow;
          gl_FragColor=vec4(mix(vec3(1.),gold,inner),1.)*(edge*a)+base*(1.-edge*a);
        }`
        }
      }`,
    }),
  );
  mesh.frustumCulled = false;
  scene.add(mesh);
  function begin(count: number) {
    if (!items || count > items.count) {
      if (items) geometry.dispose();
      const capacity = Math.max(32, count * 2);
      items = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      scales = new T.InstancedBufferAttribute(new Float32Array(capacity), 1);
      geometry.setAttribute("item", items.setUsage(T.DynamicDrawUsage));
      geometry.setAttribute("factor", scales.setUsage(T.DynamicDrawUsage));
    }
    geometry.instanceCount = 0;
    mesh.visible = false;
  }
  function add(
    x: number,
    y: number,
    r: number,
    alpha: number,
    scale: number,
    order: number,
  ) {
    const i = geometry.instanceCount++;
    if (i === 0) {
      mesh.renderOrder = order;
      mesh.visible = true;
    }
    items.setXYZW(i, x, y, r, alpha);
    scales.setX(i, scale);
  }
  function finish() {
    if (!mesh.visible) return;
    for (const attr of [items, scales]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, geometry.instanceCount * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  return { begin, add, finish, color };
}

export function createOverlay(scene: T.Scene) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const screen = new T.Vector2(),
    geometry = new T.PlaneGeometry(1, 1);
  const markers = circles(scene, screen, false);
  const lights = circles(scene, screen, true);
  const cache = new TextureCache();
  const pool: ReturnType<typeof sprite>[] = [];
  const pending: T.CanvasTexture[] = [];
  let m = 1,
    used = 0,
    order = 100,
    reference = false,
    hits = 0;
  let full: T.CanvasTexture | undefined;

  function resize(w: number, h: number) {
    m = Math.min(w, h) / 720;
    screen.set(w / m, h / m);
    cache.trim(0);
    full?.dispose();
    full = undefined;
  }
  let routeColor = "";
  function begin(
    route: string,
    stops: number,
    lightCount: number,
    compare = false,
  ) {
    reference = compare;
    if (reference && !full) {
      canvas.width = Math.round(screen.x * m);
      canvas.height = Math.round(screen.y * m);
      full = texture(canvas);
    }
    if (reference) ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < used; i++) pool[i].visible = false;
    used = hits = 0;
    order = 100;
    lights.begin(lightCount);
    markers.begin(stops + 1);
    routeColor = route;
    markers.color.set(route).convertLinearToSRGB();
  }
  function place(
    map: T.CanvasTexture,
    x: number,
    y: number,
    alpha: number,
    sx: number,
    sy: number,
  ) {
    let mesh = pool[used++];
    if (!mesh) {
      mesh = sprite(screen, geometry);
      pool.push(mesh);
      scene.add(mesh);
    }
    mesh.visible = true;
    mesh.renderOrder = order++;
    const uniforms = mesh.material.uniforms;
    uniforms.ink.value = map;
    uniforms.opacity.value = alpha;
    uniforms.rect.value.set(
      x,
      y,
      (map.image.width * sx) / m,
      (map.image.height * sy) / m,
    );
  }
  function paint(
    key: string,
    x: number,
    y: number,
    width: number,
    height: number,
    alpha: number,
    draw: Raster,
    sx = 1,
    sy = sx,
  ) {
    if (alpha <= 0 || sx <= 0 || sy <= 0) return;
    if (reference) {
      ctx.save();
      ctx.setTransform(m * sx, 0, 0, m * sy, x * m, y * m);
      ctx.globalAlpha = alpha;
      draw(ctx);
      ctx.restore();
      return;
    }
    let map = cache.get(key);
    if (!map) {
      const image = document.createElement("canvas");
      image.width = 2 * Math.ceil((width * m) / 2);
      image.height = 2 * Math.ceil((height * m) / 2);
      const c = image.getContext("2d", { willReadFrequently: true })!;
      c.setTransform(m, 0, 0, m, image.width / 2, image.height / 2);
      draw(c);
      map = texture(image);
      cache.add(key, map);
      pending.push(map);
    } else hits++;
    place(map, x, y, alpha, sx, sy);
  }
  function marker(
    x: number,
    y: number,
    r: number,
    alpha: number,
    scale: number,
    ring = false,
  ) {
    if (reference) {
      ctx.save();
      ctx.setTransform(m * scale, 0, 0, m * scale, x * m, y * m);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      if (!ring) {
        ctx.shadowColor = "#051326a6";
        ctx.shadowBlur = 5 * m;
        ctx.shadowOffsetY = 2 * m;
        ctx.fillStyle = routeColor;
        ctx.fill();
      }
      ctx.strokeStyle = ring ? routeColor : "#fff";
      ctx.lineWidth = ring ? 3.8 : 1.7;
      ctx.stroke();
      ctx.restore();
    } else markers.add(x, y, r * scale, alpha, ring ? -scale : scale, order++);
  }
  function light(x: number, y: number, r: number, alpha: number) {
    if (!reference) return lights.add(x, y, r, alpha, 1, order++);
    ctx.save();
    ctx.scale(m, m);
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, "#ffecb3");
    glow.addColorStop(0.26, "#ffb74c77");
    glow.addColorStop(1, "#ffb74c00");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    ctx.restore();
  }
  function upload(renderer: T.WebGLRenderer, metrics?: Record<string, number>) {
    if (reference && full) {
      full.needsUpdate = true;
      pending.push(full);
      place(full, screen.x / 2, screen.y / 2, 1, 1, 1);
    }
    markers.finish();
    lights.finish();
    let pixels = 0;
    for (const map of pending) {
      renderer.initTexture(map);
      pixels += map.image.width * map.image.height;
    }
    if (metrics) {
      metrics.overlayPixels = pixels;
      metrics.overlayUploads = pending.length;
      metrics.overlayHits = hits;
    }
  }
  function finish() {
    pending.length = 0;
    cache.trim();
    for (let i = 0; i < used; i++) pool[i].material.uniforms.ink.value = null;
  }
  return {
    ctx,
    screen,
    begin,
    paint,
    marker,
    light,
    resize,
    upload,
    finish,
    get reference() {
      return reference;
    },
    get scale() {
      return m;
    },
  };
}
export type Overlay = ReturnType<typeof createOverlay>;
