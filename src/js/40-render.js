/* =====================================================================
   4. RENDER · imagen texturizada sobre la malla deformada
   · GLRenderer: WebGL (preferido, mipmaps con WebGL2, sin costuras: malla compartida).
   · C2DRenderer: respaldo con canvas 2D (triángulos afines con recorte ensanchado).
   Ambos comparten la interfaz: setImage(canvas) · setMesh(world) · resize(w,h) · draw(pos)
   ===================================================================== */
class GLRenderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas; this.kind = 'webgl'; this.opts = opts;
    const attrs = { alpha: true, premultipliedAlpha: true, antialias: false, depth: true, stencil: false, preserveDrawingBuffer: !!opts.preserve };
    let gl = null;
    if (!opts.noGL2) gl = canvas.getContext('webgl2', attrs);
    this.v2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
    if (!gl) throw new Error('WebGL no disponible');
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this._initGL(); if (this._src) this.setImage(this._src); if (this._world) this.setMesh(this._world); });
    this._initGL();
  }
  _initGL() {
    const gl = this.gl;
    const vs = 'attribute vec2 a_pos;attribute vec2 a_uv;attribute float a_sh;attribute float a_z;uniform vec2 u_size;uniform float u_zs;varying vec2 v_uv;varying float v_sh;' +
      'void main(){vec2 p=a_pos/u_size;gl_Position=vec4(p.x*2.0-1.0,1.0-p.y*2.0,-clamp(a_z*u_zs,-0.95,0.95),1.0);v_uv=a_uv;v_sh=a_sh;}';
    // v_sh: sombreado del agarre 3D (0 = plano). Luz y brillo especular suaves; el color sigue premultiplicado.
    const fs = 'precision mediump float;uniform sampler2D u_tex;varying vec2 v_uv;varying float v_sh;' +
      'void main(){vec4 c=texture2D(u_tex,v_uv);if(c.a<0.02)discard;float s=clamp(v_sh,-0.7,0.7);float sp=max(s,0.0);' +
      'c.rgb=min(c.rgb*(1.0+0.55*s)+c.a*sp*sp*0.5,vec3(c.a));gl_FragColor=c;}';
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.aPos = gl.getAttribLocation(p, 'a_pos'); this.aUv = gl.getAttribLocation(p, 'a_uv'); this.aSh = gl.getAttribLocation(p, 'a_sh'); this.aZ = gl.getAttribLocation(p, 'a_z'); this.uZs = gl.getUniformLocation(p, 'u_zs');
    this.uSize = gl.getUniformLocation(p, 'u_size'); this.uTex = gl.getUniformLocation(p, 'u_tex');
    this.tex = null; this.posBuf = gl.createBuffer(); this.shBuf = gl.createBuffer(); this.zBuf = gl.createBuffer(); this._shv = -1; this.uvBuf = gl.createBuffer(); this.idxBuf = gl.createBuffer();
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);   // la parte elevada del agarre queda siempre por delante
  }
  setImage(src) {
    const gl = this.gl; this._src = src;
    if (this.tex) gl.deleteTexture(this.tex);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.v2) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  setMesh(world) {
    const gl = this.gl, { nx, ny, count } = world; this._world = world;
    const idx = new Uint16Array((nx - 1) * (ny - 1) * 6); let q = 0;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if ((i + j) & 1) { idx[q++] = a; idx[q++] = b; idx[q++] = d; idx[q++] = a; idx[q++] = d; idx[q++] = c; }
      else { idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c; }
    }
    this.nIdx = idx.length; this.W = world.W; this.H = world.H;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf); gl.bufferData(gl.ARRAY_BUFFER, world.uv, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf); gl.bufferData(gl.ARRAY_BUFFER, count * 8, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(count), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.zBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(count), gl.DYNAMIC_DRAW); this._shv = -1;
  }
  resize(w, h) { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
  draw(pos) {
    const gl = this.gl; if (!this.tex || !this.nIdx || gl.isContextLost()) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog); gl.uniform2f(this.uSize, this.W, this.H); gl.uniform1f(this.uZs, 1 / (Math.max(this.W, this.H) * 0.5));
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(this.uTex, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
    gl.enableVertexAttribArray(this.aPos); gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shBuf);   // sombreado del agarre 3D: solo se sube cuando cambia (el exportador lo ignora)
    const wd = this._world, ver = this.shadeOff || !wd ? 0 : wd.shadeVer;
    const off = this.shadeOff || !wd;
    if (ver !== this._shv) {
      const zero = off ? new Float32Array(this.opts.count || (wd ? wd.count : 0)) : null;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, off ? zero : wd.shade);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.zBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, off ? zero : wd.depth);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shBuf); this._shv = ver;
    }
    gl.enableVertexAttribArray(this.aSh); gl.vertexAttribPointer(this.aSh, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.zBuf);
    gl.enableVertexAttribArray(this.aZ); gl.vertexAttribPointer(this.aZ, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.enableVertexAttribArray(this.aUv); gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0);
  }
  destroy() { try { const e = this.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } catch (_) {} }
}

class C2DRenderer {
  constructor(canvas) { this.canvas = canvas; this.g = canvas.getContext('2d'); this.kind = '2d'; }
  setImage(src) { this.src = src; }
  setMesh(world) { this.world = world; }
  resize(w, h) { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
  draw(pos) {
    const { g, canvas: c, src, world: wd } = this; if (!src || !wd) return;
    const { nx, ny, W, H } = wd, k = c.width / W, tk = src.width / W;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    const tri = (a, b, d) => {
      const s0x = wd.uv[2 * a] * src.width, s0y = wd.uv[2 * a + 1] * src.height, s1x = wd.uv[2 * b] * src.width, s1y = wd.uv[2 * b + 1] * src.height,
            s2x = wd.uv[2 * d] * src.width, s2y = wd.uv[2 * d + 1] * src.height;
      const d0x = pos[2 * a] * k, d0y = pos[2 * a + 1] * k, d1x = pos[2 * b] * k, d1y = pos[2 * b + 1] * k, d2x = pos[2 * d] * k, d2y = pos[2 * d + 1] * k;
      const det = (s1x - s0x) * (s2y - s0y) - (s2x - s0x) * (s1y - s0y); if (Math.abs(det) < 1e-9) return;
      const m11 = ((d1x - d0x) * (s2y - s0y) - (d2x - d0x) * (s1y - s0y)) / det, m21 = ((d2x - d0x) * (s1x - s0x) - (d1x - d0x) * (s2x - s0x)) / det;
      const m12 = ((d1y - d0y) * (s2y - s0y) - (d2y - d0y) * (s1y - s0y)) / det, m22 = ((d2y - d0y) * (s1x - s0x) - (d1y - d0y) * (s2x - s0x)) / det;
      const e = d0x - m11 * s0x - m21 * s0y, f = d0y - m12 * s0x - m22 * s0y;
      const cx = (d0x + d1x + d2x) / 3, cy = (d0y + d1y + d2y) / 3;
      const ex = (x, y) => { const dx = x - cx, dy = y - cy, L = Math.hypot(dx, dy) || 1; return [x + dx / L * 0.7, y + dy / L * 0.7]; };
      const p0 = ex(d0x, d0y), p1 = ex(d1x, d1y), p2 = ex(d2x, d2y);
      g.save(); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.closePath(); g.clip();
      g.setTransform(m11, m12, m21, m22, e, f);
      const bx = Math.floor(Math.min(s0x, s1x, s2x)) - 4, by = Math.floor(Math.min(s0y, s1y, s2y)) - 4;   // margen amplio: el recorte ensanchado nunca sale del rectángulo fuente
      const bw = Math.ceil(Math.max(s0x, s1x, s2x)) + 4 - bx, bh = Math.ceil(Math.max(s0y, s1y, s2y)) + 4 - by;
      const X = Math.max(0, bx), Y = Math.max(0, by), Wd = Math.min(src.width - X, bw), Hd = Math.min(src.height - Y, bh);
      if (Wd > 0 && Hd > 0) g.drawImage(src, X, Y, Wd, Hd, X, Y, Wd, Hd);
      g.restore();
    };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
      tri(a, b, cc); tri(b, d, cc);
    }
  }
  destroy() {}
}

function createRenderer(canvas, opts = {}) {
  if (!opts.force2d && !/[?&]canvas2d/.test(location.search)) {
    try { return new GLRenderer(canvas, opts); }
    catch (err) {
      console.warn('WebGL no disponible, usando canvas 2D:', err);
      const fresh = document.createElement('canvas');           // el canvas original ya quedó ligado a WebGL
      fresh.id = canvas.id;
      if (canvas.parentNode) canvas.parentNode.replaceChild(fresh, canvas);
      canvas = fresh;
    }
  }
  return new C2DRenderer(canvas);
}
