/* ============================================================
   core.js — الإعدادات + الرياضيات + أدوات WebGL + الشيدرات
   ============================================================ */

/* ---------- 1) إعدادات الجراج والمحاكاة ---------- */
const CONFIG = {
  // الأماكن: صفان × 4 أماكن = 8 أماكن
  SLOT_W: 4.6, SLOT_D: 5.8, SLOT_CENTER_Z: 7.1,
  ROW_XS: [-10.8, -3.6, 3.6, 10.8],

  // المبنى والبوابات
  GARAGE_HALF_X: 18, GARAGE_HALF_Z: 11, WALL_H: 4.6,
  GATE_HALF_W: 2.3, GATE_H: 3.3,

  // السيارة
  CAR_HALF_L: 2.2, CAR_HALF_W: 0.975,

  // الطابور خارج البوابة ونقاط التوقف/العبور
  QUEUE_FRONT_X: -24, QUEUE_SPACING: 6.4, QUEUE_MAX: 3, QUEUE_SPAWN_OFFSET: 3.0,
  ENTRY_STOP_X: -21.7, EXIT_STOP_X: 14.5,
  ENTRY_CLEAR_X: -15.3, EXIT_CLEAR_X: 21.5, EXIT_GONE_X: 46,
  TURN: 2.5,

  // حدود الرسم
  MAX_LIGHTS: 4, MAX_CARS_SHADOW: 16,

  // ألوان السيارات (sRGB)
  CAR_COLORS: [
    [0.84, 0.15, 0.24], [0.18, 0.44, 0.95], [0.97, 0.71, 0.0], [0.09, 0.64, 0.42],
    [1.0, 0.49, 0.10], [0.55, 0.36, 0.96], [0.91, 0.93, 0.95], [0.08, 0.72, 0.67],
  ],
};

/* توليد الأماكن: الصف A خلفي (z سالب) والصف B أمامي (z موجب) */
const SLOTS = [];
for (const [prefix, sign] of [['A', -1], ['B', 1]]) {
  CONFIG.ROW_XS.forEach((x, i) => {
    SLOTS.push({ index: SLOTS.length, id: prefix + (i + 1), x, z: sign * CONFIG.SLOT_CENTER_Z, sign });
  });
}

/* ---------- 2) رياضيات المصفوفات (عمود-أولًا) ---------- */
const M = (function () {
  const I = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  /* out = a * b */
  function mul(a, b, out) {
    out = out || new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }
  function mulAll() {
    let r = arguments[0];
    for (let i = 1; i < arguments.length; i++) r = mul(r, arguments[i]);
    return r;
  }
  function translation(x, y, z) { const m = I(); m[12] = x; m[13] = y; m[14] = z; return m; }
  function scaling(x, y, z) { const m = I(); m[0] = x; m[5] = y; m[10] = z; return m; }
  function rotationX(a) {
    const m = I(), c = Math.cos(a), s = Math.sin(a);
    m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
    return m;
  }
  function rotationY(a) {
    const m = I(), c = Math.cos(a), s = Math.sin(a);
    m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
    return m;
  }
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    const m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f;
    m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
    return m;
  }
  function lookAt(eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    const zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    const xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
    ]);
  }

  /* عكس مصفوفة 4x4 */
  function invert(m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    const o = new Float32Array(16);
    if (!det) return o;
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  }

  /* مصفوفة طبيعية 3x3 (عكس-تبديل الجزء العلوي) */
  function normalMat(m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a10 = m[4], a11 = m[5], a12 = m[6], a20 = m[8], a21 = m[9], a22 = m[10];
    const b01 = a22 * a11 - a12 * a21, b11 = -a22 * a10 + a12 * a20, b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21;
    const o = new Float32Array(9);
    if (!det) { o[0] = o[4] = o[8] = 1; return o; }
    det = 1 / det;
    o[0] = b01 * det;
    o[1] = (-a22 * a01 + a02 * a21) * det;
    o[2] = (a12 * a01 - a02 * a11) * det;
    o[3] = b11 * det;
    o[4] = (a22 * a00 - a02 * a20) * det;
    o[5] = (-a12 * a00 + a02 * a10) * det;
    o[6] = b21 * det;
    o[7] = (-a21 * a00 + a01 * a20) * det;
    o[8] = (a11 * a00 - a01 * a10) * det;
    return o;
  }
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  return { mul, mulAll, translation, scaling, rotationX, rotationY, perspective, lookAt, invert, normalMat, clamp };
})();

/* ---------- 3) أدوات WebGL ---------- */
const GLU = (function () {
  function compile(gl, type, src, label) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Shader compile error [' + label + ']: ' + log);
    }
    return sh;
  }

  /* ينشئ برنامجًا وينسب المواقع: 0=aPos, 1=aNormal, 2=aUV, 3=aCorner */
  function createProgram(gl, vsSrc, fsSrc, label) {
    const vs = compile(gl, gl.VERTEX_SHADER, vsSrc, label + '.vs');
    const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc, label + '.fs');
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    ['aPos', 'aNormal', 'aUV', 'aCorner'].forEach((n, i) => gl.bindAttribLocation(prog, i, n));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Program link error [' + label + ']: ' + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(prog, i).name;
      u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, name);
    }
    return { prog, u, label };
  }

  /* يرفع ميش (positions, normals?, uvs?, indices?) إلى WebGL */
  function createMesh(gl, data) {
    const mesh = { count: data.indices.length };
    const buf = (arr) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return b;
    };
    mesh.pos = buf(data.positions);
    mesh.normal = data.normals && data.normals.length ? buf(data.normals) : null;
    mesh.uv = data.uvs && data.uvs.length ? buf(data.uvs) : null;
    mesh.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data.indices), gl.STATIC_DRAW);
    return mesh;
  }
  function drawMesh(gl, mesh, withUV) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (mesh.normal) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normal);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    }
    if (withUV && mesh.uv) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uv);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
  function createTextureFromCanvas(gl, canvas, mip) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    return tex;
  }
  return { createProgram, createMesh, drawMesh, createTextureFromCanvas };
})();

/* ---------- 4) شيدرات GLSL (ES 1.00): إضاءة، أرضية، أماكن، هالة ---------- */
const SHADERS = (function () {
  const LIGHT_UNIFORMS = [
    '#define MAX_LIGHTS ' + CONFIG.MAX_LIGHTS,
    'uniform vec3 uLightPos[MAX_LIGHTS];\nuniform vec3 uLightColor[MAX_LIGHTS];\nuniform vec3 uAmbientSky;\nuniform vec3 uAmbientGround;',
    'uniform vec3 uSunDir;\nuniform vec3 uSunColor;\nuniform vec3 uCamPos;\nuniform float uExposure;\nuniform vec3 uFogColor;',
    'uniform float uFogDensity;',
  ].join('\n');
  const LIGHT_FUNCS = [
    'vec3 pointLights(vec3 P, vec3 N, vec3 V, vec3 albedo, vec3 specColor, float shininess, float specStrength) {\n  vec3 acc = vec3(0.0);',
    '  for (int i = 0; i < MAX_LIGHTS; i++) {\n    vec3 L = uLightPos[i] - P;\n    float d = length(L);\n    L /= max(d, 0.0001);',
    '    float att = pow(max(0.0, 1.0 - d / 24.0), 2.0) * 5.0 / (1.0 + 0.12 * d * d);\n    float ndl = max(dot(N, L), 0.0);',
    '    vec3 H = normalize(L + V);\n    float spec = pow(max(dot(N, H), 0.0), shininess) * specStrength;',
    '    acc += uLightColor[i] * att * (albedo * ndl + specColor * spec * step(0.0001, ndl));\n  }\n  return acc;\n}',
    'vec3 applyAtmosphere(vec3 col, float dist) {\n  col = vec3(1.0) - exp(-col * uExposure);\n  col = pow(col, vec3(1.0 / 2.2));',
    '  float fog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));\n  return mix(col, uFogColor, clamp(fog, 0.0, 1.0));\n}',
  ].join('\n');

  /* 1) الأسطح المُضاءة: مجسمات، حوائط، سيارات */
  const litVS = [
    'attribute vec3 aPos;\nattribute vec3 aNormal;\nuniform mat4 uProj;\nuniform mat4 uView;\nuniform mat4 uModel;\nuniform mat3 uNormalMat;',
    'varying vec3 vWorldPos;\nvarying vec3 vNormal;\nvoid main() {\n  vec4 wp = uModel * vec4(aPos, 1.0);\n  vWorldPos = wp.xyz;',
    '  vNormal = uNormalMat * aNormal;\n  gl_Position = uProj * uView * wp;\n}',
  ].join('\n');
  const litFS = [
    'precision highp float;',
    LIGHT_UNIFORMS,
    'uniform vec3 uBaseColor;\nuniform vec3 uSpecColor;\nuniform vec3 uEmissive;\nuniform float uShininess;\nuniform float uSpecStrength;',
    'uniform float uRim;\nvarying vec3 vWorldPos;\nvarying vec3 vNormal;',
    LIGHT_FUNCS,
    'void main() {\n  vec3 N = normalize(vNormal);\n  vec3 V = normalize(uCamPos - vWorldPos);',
    '  vec3 albedo = pow(max(uBaseColor, vec3(0.0)), vec3(2.2));\n  vec3 amb = mix(uAmbientGround, uAmbientSky, N.y * 0.5 + 0.5) * albedo;',
    '  vec3 sun = uSunColor * albedo * max(dot(N, uSunDir), 0.0);',
    '  vec3 col = amb + sun + pointLights(vWorldPos, N, V, albedo, uSpecColor, uShininess, uSpecStrength);',
    '  col += uSpecColor * pow(1.0 - max(dot(N, V), 0.0), 3.0) * uRim * 0.35;\n  col += uEmissive;',
    '  gl_FragColor = vec4(applyAtmosphere(col, length(uCamPos - vWorldPos)), 1.0);\n}',
  ].join('\n');

  /* 2) الأرضية: قوام + ظلال ناعمة تحت السيارات (SDF) */
  const MAXCS = CONFIG.MAX_CARS_SHADOW;
  const floorVS = [
    'attribute vec3 aPos;\nattribute vec2 aUV;\nuniform mat4 uProj;\nuniform mat4 uView;\nvarying vec3 vWorldPos;\nvarying vec2 vUV;',
    'void main() {\n  vWorldPos = aPos;\n  vUV = aUV;\n  gl_Position = uProj * uView * vec4(aPos, 1.0);\n}',
  ].join('\n');
  const floorFS = [
    'precision highp float;',
    LIGHT_UNIFORMS,
    'uniform sampler2D uTex;\nuniform float uUseTex;\nuniform vec3 uTint;',
    'uniform vec4 uCarA[' + MAXCS + '];',
    'uniform vec4 uCarB[' + MAXCS + '];',
    'uniform int uCarCount;\nvarying vec3 vWorldPos;\nvarying vec2 vUV;',
    LIGHT_FUNCS,
    'float sdRoundBox(vec2 p, vec2 b, float r) {\n  vec2 q = abs(p) - b + r;\n  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;\n}',
    'void main() {\n  vec3 N = vec3(0.0, 1.0, 0.0);\n  vec3 V = normalize(uCamPos - vWorldPos);\n  vec3 albedo;\n  if (uUseTex > 0.5) {',
    '    albedo = pow(texture2D(uTex, vUV).rgb, vec3(2.2));\n  } else {\n    vec2 q = vWorldPos.xz;',
    '    float n = fract(sin(dot(floor(q * 3.7), vec2(12.9898, 78.233))) * 43758.5453);',
    '    float n2 = fract(sin(dot(floor(q * 0.6), vec2(39.346, 11.135))) * 24634.6345);\n    float g = 0.030 + 0.012 * n + 0.018 * n2;',
    '    albedo = pow(vec3(g * 0.95, g * 1.0, g * 1.12) + uTint * 0.02, vec3(2.2));\n  }\n  float shadow = 0.0;',
    '  for (int i = 0; i < ' + MAXCS + '; i++) {',
    '    if (i >= uCarCount) break;\n    vec2 rel = vWorldPos.xz - uCarA[i].xy;\n    float c = uCarB[i].x;\n    float s = uCarB[i].y;',
    '    vec2 local = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);\n    float sd = sdRoundBox(local, uCarA[i].zw, 0.55);',
    '    shadow = max(shadow, (1.0 - smoothstep(-0.55, 1.05, sd)) * uCarB[i].z);\n  }\n  vec3 amb = uAmbientSky * albedo;',
    '  vec3 sun = uSunColor * albedo * max(dot(N, uSunDir), 0.0);\n  vec3 pts = pointLights(vWorldPos, N, V, albedo, vec3(0.0), 16.0, 0.0);',
    '  vec3 col = amb + sun + pts;\n  col *= (1.0 - 0.68 * clamp(shadow, 0.0, 1.0));',
    '  gl_FragColor = vec4(applyAtmosphere(col, length(uCamPos - vWorldPos)), 1.0);\n}',
  ].join('\n');

  /* 3) أقنعة الأماكن: إطار + تعبئة + توهج (متقطع للمحجوز) */
  const slotVS = [
    'attribute vec3 aPos;\nuniform mat4 uProj;\nuniform mat4 uView;\nuniform mat4 uModel;\nuniform vec2 uSlotSize;\nvarying vec2 vLocal;',
    'void main() {\n  vLocal = aPos.xz * uSlotSize;\n  gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);\n}',
  ].join('\n');
  const slotFS = [
    'precision highp float;\nuniform vec3 uColor;\nuniform float uFill;\nuniform float uHover;\nuniform float uDashed;\nuniform float uTime;',
    'uniform vec2 uHalf;\nvarying vec2 vLocal;\nfloat sdRoundBox(vec2 p, vec2 b, float r) {\n  vec2 q = abs(p) - b + r;',
    '  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;\n}\nvoid main() {\n  float sd = sdRoundBox(vLocal, uHalf - 0.22, 0.32);',
    '  float line = 1.0 - smoothstep(0.035, 0.12, abs(sd + 0.06));\n  float halo = exp(-max(sd, 0.0) * 2.6) * 0.42;',
    '  float inside = 1.0 - smoothstep(-0.14, 0.0, sd);\n  float pulse = 0.5 + 0.5 * sin(uTime * 3.2);\n  if (uDashed > 0.5) {',
    '    float f = fract(atan(vLocal.y, vLocal.x) * 3.8197 + uTime * 0.85);\n    line *= smoothstep(0.42, 0.5, abs(f - 0.5) * 2.0);',
    '    halo *= 0.55 * (0.6 + 0.4 * pulse);\n  }\n  float fillA = inside * (uFill + 0.035 * pulse * uFill);',
    '  float alpha = clamp(line * 0.95 + halo * 0.6 + fillA + uHover * 0.10 * inside, 0.0, 1.0);',
    '  vec3 col = uColor * (1.0 + 0.45 * line + 0.55 * uHover);\n  gl_FragColor = vec4(col, alpha);\n}',
  ].join('\n');

  /* 4) هالة مضيئة (Billboard + جمع إضافي) */
  const glowVS = [
    'attribute vec2 aCorner;\nuniform mat4 uProj;\nuniform mat4 uView;\nuniform vec3 uCenter;\nuniform vec3 uRight;\nuniform vec3 uUp;',
    'uniform float uSize;\nvarying vec2 vP;\nvoid main() {\n  vP = aCorner;\n  vec3 wp = uCenter + (uRight * aCorner.x + uUp * aCorner.y) * uSize;',
    '  gl_Position = uProj * uView * vec4(wp, 1.0);\n}',
  ].join('\n');
  const glowFS = [
    'precision mediump float;\nuniform vec3 uColor;\nuniform float uIntensity;\nvarying vec2 vP;\nvoid main() {\n  float r = length(vP);',
    '  float a = exp(-r * r * 5.0) * (1.0 - smoothstep(0.75, 1.0, r));\n  gl_FragColor = vec4(uColor * a * uIntensity, 1.0);\n}',
  ].join('\n');
  return { litVS, litFS, floorVS, floorFS, slotVS, slotFS, glowVS, glowFS };
})();
