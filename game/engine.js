/* Hans Snake War — tiny WebGL2 instanced renderer (no dependencies) */
'use strict';
(function (global) {
  // ---------- math ----------
  const M4 = {
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    },
    lookAt(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
    },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
      }
      return o;
    }
  };

  // ---------- geometry ----------
  function sphereGeo(lat, lon) {
    const p = [], n = [], idx = [];
    for (let i = 0; i <= lat; i++) {
      const th = i * Math.PI / lat, st = Math.sin(th), ct = Math.cos(th);
      for (let j = 0; j <= lon; j++) {
        const ph = j * 2 * Math.PI / lon;
        const x = st * Math.cos(ph), y = ct, z = st * Math.sin(ph);
        p.push(x, y, z); n.push(x, y, z);
      }
    }
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
      const a = i * (lon + 1) + j, b = a + lon + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    return { p, n, idx };
  }
  function coneGeo(seg) {
    const p = [], n = [], idx = [];
    const s = 1 / Math.sqrt(2);
    for (let j = 0; j < seg; j++) {
      const a0 = j / seg * Math.PI * 2, a1 = (j + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
      const b = p.length / 3;
      p.push(Math.cos(a0), 0, Math.sin(a0), Math.cos(a1), 0, Math.sin(a1), 0, 1, 0);
      n.push(Math.cos(a0) * s, s, Math.sin(a0) * s, Math.cos(a1) * s, s, Math.sin(a1) * s, Math.cos(am) * s, s, Math.sin(am) * s);
      idx.push(b, b + 2, b + 1);
      const c = p.length / 3;
      p.push(Math.cos(a0), 0, Math.sin(a0), Math.cos(a1), 0, Math.sin(a1), 0, 0, 0);
      n.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
      idx.push(c, c + 1, c + 2);
    }
    return { p, n, idx };
  }
  function quadGeo() { // xz plane, -1..1
    return { p: [-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], n: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], idx: [0, 2, 1, 0, 3, 2] };
  }
  function ringGeo(seg) { // open cylinder radius 1, y 0..1
    const p = [], n = [], idx = [];
    for (let j = 0; j <= seg; j++) {
      const a = j / seg * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      p.push(x, 0, z, x, 1, z); n.push(-x, 0, -z, -x, 0, -z);
    }
    for (let j = 0; j < seg; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    return { p, n, idx };
  }

  // ---------- shaders ----------
  const VS_INST = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec3 i_off;
layout(location=3) in vec3 i_scl;
layout(location=4) in float i_yaw;
layout(location=5) in vec4 i_col;
uniform mat4 u_vp;
out vec3 v_n; out vec3 v_w; out vec4 v_c; out vec2 v_uv;
void main(){
  vec3 p=a_pos*i_scl; float c=cos(i_yaw), s=sin(i_yaw);
  p=vec3(c*p.x-s*p.z, p.y, s*p.x+c*p.z);
  vec3 n=a_nrm/i_scl; n=vec3(c*n.x-s*n.z, n.y, s*n.x+c*n.z);
  vec3 w=p+i_off; v_w=w; v_n=n; v_c=i_col; v_uv=a_pos.xz;
  gl_Position=u_vp*vec4(w,1.0);
}`;
  const FS_LIT = `#version 300 es
precision highp float;
in vec3 v_n; in vec3 v_w; in vec4 v_c; in vec2 v_uv;
uniform vec3 u_cam; uniform vec3 u_fog; uniform vec2 u_fogR; uniform vec3 u_light;
out vec4 o;
void main(){
  vec3 n=normalize(v_n); vec3 V=normalize(u_cam-v_w); vec3 L=normalize(u_light);
  float d=max(dot(n,L),0.0);
  float hemi=0.5+0.5*n.y;
  vec3 base=v_c.rgb;
  vec3 amb=mix(vec3(0.10,0.07,0.18),vec3(0.42,0.46,0.62),hemi);
  vec3 H=normalize(L+V); float sp=pow(max(dot(n,H),0.0),48.0)*0.55;
  float rim=pow(1.0-max(dot(n,V),0.0),2.5)*0.5;
  vec3 col=base*(amb+d*vec3(1.0,0.94,0.84)*0.95)+vec3(sp)+rim*mix(vec3(0.35,0.7,1.0),base,0.55);
  col=mix(col,base*1.45+0.12,clamp(v_c.a,0.0,1.0));
  float f=smoothstep(u_fogR.x,u_fogR.y,length(u_cam-v_w));
  o=vec4(mix(col,u_fog,f),1.0);
}`;
  const FS_BLOB = `#version 300 es
precision highp float;
in vec3 v_n; in vec3 v_w; in vec4 v_c; in vec2 v_uv;
out vec4 o;
void main(){
  float r=length(v_uv);
  float a=(1.0-smoothstep(0.15,1.0,r))*v_c.a;
  o=vec4(v_c.rgb*a,a);
}`;
  const VS_GROUND = `#version 300 es
layout(location=0) in vec3 a_pos;
uniform mat4 u_vp; uniform float u_size;
out vec3 v_w;
void main(){ vec3 w=a_pos*u_size; v_w=w; gl_Position=u_vp*vec4(w,1.0); }`;
  const FS_GROUND = `#version 300 es
precision highp float;
in vec3 v_w;
uniform vec3 u_cam; uniform vec3 u_fog; uniform vec2 u_fogR; uniform float u_R; uniform float u_t;
out vec4 o;
float hexd(vec2 p){
  const vec2 s=vec2(1.0,1.7320508);
  vec2 a=mod(p,s)-s*0.5; vec2 b=mod(p-s*0.5,s)-s*0.5;
  vec2 g=dot(a,a)<dot(b,b)?a:b;
  g=abs(g);
  return max(dot(g,normalize(s)),g.x);
}
void main(){
  vec2 p=v_w.xz; float r=length(p);
  float h=hexd(p/3.2);
  float line=smoothstep(0.43,0.5,h);
  vec3 base=vec3(0.035,0.06,0.10);
  vec3 cell=mix(base, vec3(0.05,0.09,0.14), 0.5+0.5*sin(p.x*0.05+p.y*0.04));
  float pulse=0.5+0.5*sin(r*0.12-u_t*1.2);
  vec3 grid=vec3(0.05,0.55,0.62)*(0.22+0.18*pulse);
  vec3 col=mix(cell,grid,line*0.9);
  float edge=smoothstep(u_R-14.0,u_R,r);
  col=mix(col,col*0.7+vec3(0.55,0.06,0.18)*0.5,edge);
  float ring=exp(-abs(r-u_R)*0.9);
  col+=vec3(1.0,0.15,0.4)*ring*1.2;
  if(r>u_R){ col=mix(vec3(0.07,0.01,0.04),vec3(0.2,0.02,0.07),line*0.6); }
  float f=smoothstep(u_fogR.x,u_fogR.y,length(u_cam-v_w));
  o=vec4(mix(col,u_fog,f),1.0);
}`;
  const VS_WALL = `#version 300 es
layout(location=0) in vec3 a_pos;
uniform mat4 u_vp; uniform float u_R; uniform float u_H;
out float v_y; out float v_a;
void main(){ vec3 w=vec3(a_pos.x*u_R,a_pos.y*u_H,a_pos.z*u_R); v_y=a_pos.y; v_a=atan(a_pos.z,a_pos.x); gl_Position=u_vp*vec4(w,1.0); }`;
  const FS_WALL = `#version 300 es
precision highp float;
in float v_y; in float v_a; uniform float u_t;
out vec4 o;
void main(){
  float s=0.5+0.5*sin(v_a*90.0+u_t*3.0);
  float a=(1.0-v_y)*(0.35+0.25*s);
  vec3 c=mix(vec3(1.0,0.1,0.35),vec3(1.0,0.55,0.2),v_y);
  o=vec4(c*a,a);
}`;

  function compile(gl, vs, fs) {
    const mk = (t, s) => {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }

  const STRIDE = 11; // off3 scl3 yaw1 col4

  class Batch {
    constructor(gl, geo, max) {
      this.gl = gl; this.max = max; this.count = 0;
      this.data = new Float32Array(max * STRIDE);
      this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      const inter = new Float32Array(geo.p.length * 2);
      for (let i = 0; i < geo.p.length / 3; i++) { inter.set(geo.p.slice(i * 3, i * 3 + 3), i * 6); inter.set(geo.n.slice(i * 3, i * 3 + 3), i * 6 + 3); }
      gl.bufferData(gl.ARRAY_BUFFER, inter, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geo.idx), gl.STATIC_DRAW);
      this.nIdx = geo.idx.length;
      this.ibuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
      const at = (loc, size, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off * 4); gl.vertexAttribDivisor(loc, 1); };
      at(2, 3, 0); at(3, 3, 3); at(4, 1, 6); at(5, 4, 7);
      gl.bindVertexArray(null);
    }
    reset() { this.count = 0; }
    push(x, y, z, sx, sy, sz, yaw, r, g, b, a) {
      if (this.count >= this.max) return;
      const d = this.data, o = this.count++ * STRIDE;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = sx; d[o + 4] = sy; d[o + 5] = sz; d[o + 6] = yaw;
      d[o + 7] = r; d[o + 8] = g; d[o + 9] = b; d[o + 10] = a;
    }
    draw() {
      if (!this.count) return;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ibuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * STRIDE);
      gl.bindVertexArray(this.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0, this.count);
      gl.bindVertexArray(null);
    }
  }

  function simpleVao(gl, geo) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.p), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(geo.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: geo.idx.length };
  }

  class Renderer {
    constructor(canvas) {
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
      if (!gl) throw new Error('WebGL2 not supported');
      this.gl = gl; this.canvas = canvas;
      this.lit = compile(gl, VS_INST, FS_LIT);
      this.blob = compile(gl, VS_INST, FS_BLOB);
      this.ground = compile(gl, VS_GROUND, FS_GROUND);
      this.wall = compile(gl, VS_WALL, FS_WALL);
      this.spheres = new Batch(gl, sphereGeo(10, 16), 24000);
      this.cones = new Batch(gl, coneGeo(12), 4000);
      this.shadows = new Batch(gl, quadGeo(), 12000);
      this.glows = new Batch(gl, quadGeo(), 6000);
      this.groundVao = simpleVao(gl, quadGeo());
      this.wallVao = simpleVao(gl, ringGeo(128));
      this.fog = [0.02, 0.025, 0.06];
      this.fogR = [90, 260];
      this.light = [0.45, 1.0, 0.3];
      this.vp = null; this.cam = [0, 50, 50];
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
    }
    resize() {
      const c = this.canvas, w = Math.floor(c.clientWidth * this.dpr), h = Math.floor(c.clientHeight * this.dpr);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      this.gl.viewport(0, 0, c.width, c.height);
    }
    setCamera(eye, target, fov) {
      const c = this.canvas, aspect = c.width / Math.max(1, c.height);
      // widen FOV on tall portrait screens so the arena reads well on phones
      const f = aspect < 1 ? Math.min(1.25, fov / Math.pow(aspect, 0.35)) : fov;
      this.proj = M4.perspective(f, aspect, 0.5, 900);
      this.view = M4.lookAt(eye, target, [0, 1, 0]);
      this.vp = M4.mul(this.proj, this.view); this.cam = eye;
    }
    project(x, y, z) { // -> css px
      const m = this.vp; const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 0.01) return null;
      return [(cx / cw * 0.5 + 0.5) * this.canvas.clientWidth, (1 - (cy / cw * 0.5 + 0.5)) * this.canvas.clientHeight, cw];
    }
    begin() { this.spheres.reset(); this.cones.reset(); this.shadows.reset(); this.glows.reset(); }
    render(arenaR, t) {
      const gl = this.gl, f = this.fog;
      gl.clearColor(f[0], f[1], f[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      // ground
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.ground.p); const gu = this.ground.u;
      gl.uniformMatrix4fv(gu.u_vp, false, this.vp); gl.uniform1f(gu.u_size, arenaR + 260);
      gl.uniform3fv(gu.u_cam, this.cam); gl.uniform3fv(gu.u_fog, f); gl.uniform2fv(gu.u_fogR, this.fogR); gl.uniform1f(gu.u_R, arenaR); gl.uniform1f(gu.u_t, t);
      gl.bindVertexArray(this.groundVao.vao); gl.drawElements(gl.TRIANGLES, this.groundVao.n, gl.UNSIGNED_SHORT, 0);
      // shadows + glows
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.useProgram(this.blob.p); gl.uniformMatrix4fv(this.blob.u.u_vp, false, this.vp);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.shadows.draw();
      gl.blendFunc(gl.ONE, gl.ONE); this.glows.draw();
      // lit
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.useProgram(this.lit.p); const lu = this.lit.u;
      gl.uniformMatrix4fv(lu.u_vp, false, this.vp); gl.uniform3fv(lu.u_cam, this.cam); gl.uniform3fv(lu.u_fog, f); gl.uniform2fv(lu.u_fogR, this.fogR); gl.uniform3fv(lu.u_light, this.light);
      this.spheres.draw(); this.cones.draw();
      // wall
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.useProgram(this.wall.p); const wu = this.wall.u;
      gl.uniformMatrix4fv(wu.u_vp, false, this.vp); gl.uniform1f(wu.u_R, arenaR); gl.uniform1f(wu.u_H, 5); gl.uniform1f(wu.u_t, t);
      gl.bindVertexArray(this.wallVao.vao); gl.drawElements(gl.TRIANGLES, this.wallVao.n, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.BLEND);
    }
  }
  global.HSWEngine = { Renderer, M4 };
})(window);
