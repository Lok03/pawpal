// Makes one flat picture look alive: the head turns as if it were round, the
// eyes follow a point, blink, and the ears sway. A small WebGL shader bends the
// picture, so no extra drawings are needed.
//
// Set up per pose in pet.json, in px of that picture:
//   "live": { "idle": {
//     "head": { x, y, rx, ry },               the head as an ellipse, without ears
//     "neck": { x, y },                       the point the head tilts around
//     "eyes": [{ x, y, rx, ry }, ...],        each eye including its outline
//     "skin": "#FDF0E2",                      colour around the eyes, for blinking
//     "ears": 450,                            optional: everything above this y sways
//     "lashes": true                          optional: lashes stick out past the eyes, close them too
//   } }
/* global window, document */
(function () {
  const PAD = 0.08; // room round the picture so a tilted head isn't cut off
  const VERT = `#version 300 es
    in vec2 a; out vec2 uv;
    void main() { uv = a * 0.5 + 0.5; uv.y = 1.0 - uv.y; gl_Position = vec4(a, 0.0, 1.0); }`;
  const FRAG = `#version 300 es
    precision highp float;
    in vec2 uv; out vec4 color;
    uniform sampler2D img;
    uniform vec2 size, neck, turn, gaze;
    uniform vec4 head, eyes[2];
    uniform vec3 skin;
    uniform float lashes, roll, open, earsY, ear, lod, breath;
    // the picture at q, with the inside of the eyes moved towards the gaze
    vec4 look(vec2 q) {
      for (int i = 0; i < 2; i++) {
        vec4 e = eyes[i];
        if (e.z <= 0.0) continue;
        vec2 m = (q - e.xy) / e.zw;
        q -= gaze * e.zw * vec2(0.24, 0.2) * max(0.0, 1.0 - dot(m, m));
      }
      vec2 t = q / size;
      return any(lessThan(t, vec2(0.0))) || any(greaterThan(t, vec2(1.0))) ? vec4(0.0) : textureLod(img, t, lod);
    }
    // look(q), with the eyes blinking: they squeeze to a soft curved line, the rest fills with skin
    vec4 face(vec2 q) {
      vec4 c = look(q);
      float inside = c.a; // never paint outside the picture
      for (int i = 0; i < 2; i++) {
        vec4 e = eyes[i];
        if (e.z <= 0.0 || open > 0.99) continue;
        // lashes point away from the nose; a far eye is close to the outline, which must stay
        bool outer = i == 0 ? q.x < e.x : q.x > e.x;
        vec2 room = e.zw * (lashes > 0.0 ? vec2(e.z < e.w * 0.8 ? 1.08 : outer ? 1.75 : 1.2, q.y > e.y ? 1.12 : 1.45) : vec2(1.22));
        vec2 lid = (q - e.xy) / room;
        float r = dot(lid, lid);
        if (r >= 1.0) continue;
        float line = e.y + e.w * (1.0 - open) * (0.2 + 0.25 * (1.0 - lid.x * lid.x));
        vec2 s = vec2(q.x, e.y + (q.y - line) / open);
        vec2 o = (s - e.xy) / vec2(room.x, e.w * (lashes > 0.0 ? 1.45 : 1.22));
        vec4 shut = mix(look(s), vec4(skin, 1.0), smoothstep(0.7, 0.95, dot(o, o))) * inside;
        c = mix(shut, c, smoothstep(0.75, 1.0, r));
        // fully closed: one soft drawn line
        float bow = abs(lid.y - 0.12 - 0.3 * (1.0 - lid.x * lid.x)) / (0.085 * sqrt(max(0.0, 1.0 - lid.x * lid.x * 1.3)) + 0.001);
        c = mix(c, mix(vec4(0.29, 0.14, 0.09, 1.0), vec4(skin, 1.0), smoothstep(0.7, 1.2, bow)) * inside, smoothstep(0.55, 0.4, open) * smoothstep(1.0, 0.85, r));
      }
      return c;
    }
    void main() {
      vec2 q = (uv * ${(1 + 2 * PAD).toFixed(2)} - ${PAD.toFixed(2)}) * size;
      // Offset the two ear tips independently. Let hair and knitwear settle
      // a fraction later than the chest, keeping the feet fixed.
      float torso = smoothstep(neck.y - head.w * 0.2, neck.y + head.w * 0.3, q.y)
                  * (1.0 - smoothstep(neck.y + head.w * 0.3, size.y, q.y));
      q.x -= (q.x - neck.x) * torso * breath * 0.018;
      q.y += head.w * 0.018 * breath * torso;
      if (earsY > 0.0) q.x += sign(q.x-head.x) * breath * head.z * 0.034
                            * (1.0-smoothstep(0.0,earsY,q.y));
      else q.x -= torso * (roll + ear) * head.z * 0.3;
      // tilt the head round the neck, fading out into the body
      float a = -roll * (1.0 - smoothstep(neck.y - head.w * 0.2, neck.y + head.w * 0.25, q.y));
      vec2 d = q - neck;
      q = neck + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a));
      // the ears sit at the back of the head, so they move against the turn
      float up = max(0.0, earsY - q.y) / head.w;
      q.x -= (ear - turn.x * 0.05) * head.z * up * up;
      // the middle of the face is nearest to you, so it moves the most
      vec2 n = (q - head.xy) / head.zw;
      float near = max(0.0, 1.0 - dot(n, n));
      q -= turn * head.zw * vec2(0.2, 0.13) * near * near;
      color = face(q);
    }`;

  const canvas = document.createElement('canvas');
  let gl = null; let u = null; let textures = new WeakMap();

  function init() {
    gl = canvas.getContext('webgl2', { premultipliedAlpha: true });
    if (!gl) return;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error('face shader:', gl.getShaderInfoLog(s));
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    u = Object.fromEntries(['size', 'neck', 'turn', 'gaze', 'head', 'eyes', 'skin', 'roll', 'open', 'earsY', 'ear', 'lod', 'lashes', 'breath'].map((n) => [n, gl.getUniformLocation(prog, n)]));
    textures = new WeakMap();
  }
  // the graphics card can drop everything, e.g. after sleep: the pet is flat until it's back
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', init);
  init();

  function useTexture(img) {
    if (textures.has(img)) { gl.bindTexture(gl.TEXTURE_2D, textures.get(img)); return; }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    textures.set(img, t);
  }

  // Draws img at (x, y, w, h) with the face alive. False if it can't: draw it flat instead.
  // f = { turn: {x, y}, gaze: {x, y} (each -1..1), roll, ear, open: 0..1 }
  window.drawFace = function drawFace(ctx, img, x, y, w, h, cfg, f) {
    if (!gl || gl.isContextLost()) return false;
    const m = ctx.getTransform();
    const zoom = Math.min(img.width / w, Math.hypot(m.a, m.b));
    const cw = Math.ceil(w * zoom * (1 + 2 * PAD)); const ch = Math.ceil(h * zoom * (1 + 2 * PAD));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    gl.viewport(0, 0, cw, ch);
    useTexture(img);
    const { head, neck } = cfg;
    const c = parseInt(cfg.skin.slice(1), 16);
    gl.uniform2f(u.size, img.width, img.height);
    gl.uniform2f(u.neck, neck.x, neck.y);
    gl.uniform4f(u.head, head.x, head.y, head.rx, head.ry);
    gl.uniform4fv(u.eyes, [0, 1].flatMap((i) => { const e = cfg.eyes[i]; return e ? [e.x, e.y, e.rx, e.ry] : [0, 0, 0, 0]; }));
    gl.uniform3f(u.skin, (c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
    gl.uniform2f(u.turn, f.turn.x, f.turn.y);
    gl.uniform2f(u.gaze, f.gaze.x, f.gaze.y);
    gl.uniform1f(u.lashes, cfg.lashes ? 1 : 0);
    gl.uniform1f(u.roll, f.roll);
    gl.uniform1f(u.open, Math.max(0.14, f.open));
    gl.uniform1f(u.earsY, cfg.ears || 0);
    gl.uniform1f(u.ear, f.ear);
    gl.uniform1f(u.breath, f.breath || 0);
    gl.uniform1f(u.lod, Math.max(0, Math.log2(img.width / (w * zoom))));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    ctx.drawImage(canvas, x - w * PAD, y - h * PAD, w * (1 + 2 * PAD), h * (1 + 2 * PAD));
    return true;
  };
}());
