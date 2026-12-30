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
//     "ball": { x, y, rx, ry },               optional: the face as a ball. The features below
//     "parts": [{ x, y, rx, ry }, ...],       are lifted: left eye with lashes, left brow, left
//                                             cheek, nose and mouth, right eye, brow and cheek,
//     "hair": { x, y, r }                     off the skin and really turn round the ball, so
//                                             she can look to both sides. Needs plain skin.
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
    uniform vec4 head, eyes[2], ball, parts[7];
    uniform vec3 hair, across; // across: from the left eye to the right one, on the ball
    uniform mat3 spin; // from the turned face back to the drawn one
    uniform vec3 skin;
    uniform float noseX, roll, open, earsY, ear, lod;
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
      bool lashes = ball.z > 0.0;
      for (int i = 0; i < 2; i++) {
        vec4 e = eyes[i];
        if (e.z <= 0.0 || open > 0.99) continue;
        vec2 room = e.zw * (lashes ? vec2(1.45, q.y > e.y ? 1.12 : 1.45) : vec2(1.22)); // not onto the cheeks
        vec2 lid = (q - e.xy) / room;
        float r = dot(lid, lid);
        if (r >= 1.0) continue;
        float line = e.y + e.w * (1.0 - open) * (0.2 + 0.25 * (1.0 - lid.x * lid.x));
        vec2 s = vec2(q.x, e.y + (q.y - line) / open);
        vec2 o = (s - e.xy) / (e.zw * (lashes ? 1.45 : 1.22));
        vec4 shut = mix(look(s), vec4(skin, 1.0), smoothstep(0.7, 0.95, dot(o, o)));
        c = mix(shut, c, smoothstep(0.75, 1.0, r));
        // fully closed: one soft drawn line
        float bow = abs(lid.y - 0.12 - 0.3 * (1.0 - lid.x * lid.x)) / (0.085 * sqrt(max(0.0, 1.0 - lid.x * lid.x * 1.3)) + 0.001);
        c = mix(c, mix(vec4(0.29, 0.14, 0.09, 1.0), vec4(skin, 1.0), smoothstep(0.7, 1.2, bow)), smoothstep(0.55, 0.4, open) * smoothstep(1.0, 0.85, r));
      }
      return c;
    }
    // 1 on a feature of the drawn face, 0 on bare skin
    float feature(vec2 q, int from, int to) {
      float m = 0.0;
      for (int i = from; i < to; i++) {
        vec2 d = abs(q - parts[i].xy) / parts[i].zw; d = pow(d, vec2(i < 4 ? 3.0 : 2.0)); // the right ones are close to the outline
        m = max(m, 1.0 - smoothstep(1.0, 1.35, d.x + d.y));
      }
      return m;
    }
    void main() {
      vec2 q = (uv * ${(1 + 2 * PAD).toFixed(2)} - ${PAD.toFixed(2)}) * size;
      // tilt the head round the neck, fading out into the body
      float a = -roll * (1.0 - smoothstep(neck.y - head.w * 0.2, neck.y + head.w * 0.25, q.y));
      // and the whole head leans a little into the turn
      float loose = 1.0 - smoothstep(neck.y - head.w * 0.3, neck.y, q.y);
      if (ball.z > 0.0) q -= turn * head.zw * vec2(0.05, 0.03) * loose;
      vec2 d = q - neck;
      q = neck + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a));
      // the ears sit at the back of the head, so they move against the turn
      float up = max(0.0, earsY - q.y) / head.w;
      q.x -= (ear - turn.x * 0.05) * head.z * up * up;
      if (ball.z > 0.0) {
        vec2 seen = (q - ball.xy) / ball.zw;
        // the ear on the side that comes forward gets bigger, the other one smaller
        vec2 base = vec2(head.x, earsY);
        vec2 o = q - base;
        float rise = smoothstep(0.0, 0.5, -o.y / head.w + 0.5 * smoothstep(0.7, 0.9, abs(o.x) / head.z)); // drooping tips belong to the ear too
        float side = o.x / length(vec2(o.x, head.z)) * 1.3;
        o /= 1.0 + rise * vec2(-0.1 * turn.x * side, 0.14 * turn.y - 0.06 * turn.x * side);
        q = base + o;
        // the fringe slides along with the forehead
        vec2 f = (q - hair.xy) / hair.z;
        if (hair.z > 0.0) q -= turn * vec2(0.3, 0.1) * hair.z * exp(-2.0 * dot(f, f));
        vec4 bare = look(q);
        bare.rgb = mix(bare.rgb, skin, feature(q, 0, 7) * bare.a);
        color = bare;
        float r = dot(seen, seen);
        if (r < 1.0) {
          vec3 p = spin * vec3(seen, sqrt(1.0 - r));
          if (p.z > 0.0) {
            vec2 s = ball.xy + p.xy * ball.zw;
            // the drawn far side is squashed, so when it comes to the front the near side mirrored is used
            float swap = smoothstep(0.04, 0.12, -turn.x); // quick, or the eye shows both
            float lead = smoothstep(0.0, 0.35, -turn.x);
            vec3 f = mix(skin, face(s).rgb, max(feature(s, 0, 3), feature(s, 4, 7) * (1.0 - swap)));
            vec2 nose = s + vec2(noseX * lead, 0.0); // it sticks out, so it leads to whichever side she looks
            f += (look(nose).rgb - skin) * feature(nose, 3, 4);
            float side = dot(p, across);
            if (side > 0.0 && swap > 0.0) {
              s = ball.xy + (p - 2.0 * side * across).xy * ball.zw;
              f += (face(s).rgb - skin) * feature(s, 0, 3) * swap;
            }
            f = mix(skin, f, smoothstep(0.02, 0.12, p.z));
            // only onto skin: features slip behind the fringe and the edge of the face
            float on = 1.0 - smoothstep(0.12, 0.3, distance(bare.rgb, skin));
            color.rgb = mix(mix(bare.rgb, min(bare.rgb, f), smoothstep(0.7, 0.55, p.z)), bare.rgb + f - skin, on);
          }
        }
        return;
      }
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
    u = Object.fromEntries(['size', 'neck', 'turn', 'gaze', 'head', 'eyes', 'skin', 'roll', 'open', 'earsY', 'ear', 'lod', 'ball', 'parts', 'hair', 'spin', 'across', 'noseX'].map((n) => [n, gl.getUniformLocation(prog, n)]));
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
    const { ball, hair, parts = [] } = cfg;
    gl.uniform4f(u.ball, ...(ball ? [ball.x, ball.y, ball.rx, ball.ry] : [0, 0, 0, 0]));
    gl.uniform3f(u.hair, ...(hair ? [hair.x, hair.y, hair.r] : [0, 0, 0]));
    gl.uniform4fv(u.parts, Array.from({ length: 7 }, (_, i) => (parts[i] ? [parts[i].x, parts[i].y, parts[i].rx, parts[i].ry] : [0, 0, 0, 0])).flat());
    // she's drawn looking a bit to the front already, so there's further to go the other way
    const yaw = f.turn.x * (f.turn.x < 0 ? 0.73 : 0.3); const pitch = f.turn.y * 0.3;
    const cy = Math.cos(yaw); const sy = Math.sin(yaw); const cp = Math.cos(pitch); const sp = Math.sin(pitch);
    gl.uniformMatrix3fv(u.spin, false, [cy, 0, sy, -sp * sy, cp, sp * cy, -cp * sy, -sp, cp * cy]);
    if (ball) {
      const [l, r] = cfg.eyes.map((e) => { const ex = (e.x - ball.x) / ball.rx; const ey = (e.y - ball.y) / ball.ry; return [ex, ey, Math.sqrt(1 - ex * ex - ey * ey)]; });
      const d = r.map((v, i) => v - l[i]); const len = Math.hypot(...d);
      const mid = l.map((v, i) => v + r[i]);
      gl.uniform1f(u.noseX, 1.1 * (parts[3].x - ball.x - ball.rx * mid[0] / Math.hypot(...mid)));
      gl.uniform3f(u.across, ...d.map((v) => v / len));
    }
    gl.uniform1f(u.roll, f.roll);
    gl.uniform1f(u.open, Math.max(0.14, f.open));
    gl.uniform1f(u.earsY, cfg.ears || 0);
    gl.uniform1f(u.ear, f.ear);
    gl.uniform1f(u.lod, Math.max(0, Math.log2(img.width / (w * zoom))));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    ctx.drawImage(canvas, x - w * PAD, y - h * PAD, w * (1 + 2 * PAD), h * (1 + 2 * PAD));
    return true;
  };
}());
