import { libraryShaders } from './shader-library.js';

export const shaders = {
  ...libraryShaders,
  'Warp grid': `void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 p = (fragCoord - .5 * iResolution.xy) / iResolution.y;
    float phase = 6.2831853 * iTime / iLoopDuration;
    vec2 grid = vec2(p.x + .28 * sin(p.y * 5. + phase), p.y + .12 * cos(p.x * 2. - phase));
    vec2 cell = abs(fract(grid * 4. + vec2(iTime / iLoopDuration, 0.)) - .5);
    float line = 1. - smoothstep(.015, .18, min(cell.x, cell.y));
    vec3 color = mix(vec3(.015, .02, .10), vec3(.12, .17, .37), .5 + .5 * sin(p.x - phase));
    vec3 glow = mix(vec3(.09, .90, 1.), vec3(.9, .16, .67), .5 + .5 * sin(p.x * 2. + phase));
    fragColor = vec4(color + glow * line * .80, 1.);
}`,
  'Liquid light': `void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 p = (fragCoord - .5 * iResolution.xy) / iResolution.y;
    float phase = 6.2831853 * iTime / iLoopDuration;
    float wave = sin(4.3 * p.x + phase + 1.7 * sin(p.y * 5. - phase));
    float wave2 = cos(7. * p.y - phase + 2. * cos(p.x * 2. + phase));
    float light = smoothstep(.12, .86, .5 + .23 * wave + .26 * wave2);
    vec3 color = mix(vec3(.02, .025, .16), vec3(.06, .82, .7), light);
    color += vec3(.42, .07, .27) * pow(max(0., .5 + .5 * wave2), 4.);
    fragColor = vec4(color, 1.);
}`,
  'Orbit rings': `void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = (fragCoord - .5 * iResolution.xy) / iResolution.y;
    float turn = iTime / iLoopDuration;
    float phase = 6.2831853 * turn;
    vec2 p = uv - vec2(.65 * sin(phase), .14 * cos(phase));
    float r = length(p);
    float ring = abs(fract(r * 4. - turn) - .5);
    float glow = (1. - smoothstep(.02, .26, ring)) / (1. + 2. * r);
    vec3 neon = mix(vec3(.40, .20, 1.), vec3(1., .48, .16), .5 + .5 * cos(r * 3. - phase));
    fragColor = vec4(vec3(.03, .02, .10) + glow * neon, 1.);
}`
};

const vertexCode = `#version 300 es
void main() {
  vec2 position = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(position * 2. - 1., 0., 1.);
}`;

const fragmentHeader = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform int iFrame;
uniform float iFrameRate;
uniform vec4 iMouse;
uniform vec4 iDate;
uniform float iSampleRate;
uniform float iLoopDuration;
uniform sampler2D iChannel0;
uniform vec3 iChannelResolution[4];
uniform float iChannelTime[4];
out vec4 shaderColor;
#line 1
`;

let renderer;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  const detail = gl.getShaderInfoLog(shader);
  gl.deleteShader(shader);
  throw new Error(detail || 'Could not compile the shader.');
}

function initRenderer() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('Shader backgrounds require WebGL 2. Check hardware acceleration and restart the app.');
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexCode);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return { canvas, gl, vertex };
}

function activeProgram(code) {
  if (!renderer || renderer.gl.isContextLost()) renderer = initRenderer();
  const instance = renderer;
  const { gl, vertex } = instance;
  if (instance.code === code) return instance;
  const body = code.replace(/^\s*#version\s+300\s+es[^\S\r\n]*(?:\r?\n|$)/, '');
  const fragment = compile(gl, gl.FRAGMENT_SHADER, `${fragmentHeader}${body}
void main() {
  mainImage(shaderColor, gl_FragCoord.xy);
  shaderColor.a = 1.;
}`);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const detail = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(detail || 'Could not link the shader.');
  }
  if (instance.program) gl.deleteProgram(instance.program);
  const names = ['iResolution', 'iTime', 'iTimeDelta', 'iFrame', 'iFrameRate', 'iMouse', 'iDate', 'iSampleRate', 'iLoopDuration', 'iChannel0', 'iChannelResolution[0]', 'iChannelTime[0]'];
  instance.program = program;
  instance.uniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
  instance.code = code;
  return instance;
}

export function prepareShader(code, { width, height, count, delay, texture, speed, startFrame }) {
  const { canvas, gl, program, uniforms } = activeProgram(code);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  gl.useProgram(program);
  gl.uniform1i(uniforms.iChannel0, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  if (texture) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.uniform3fv(uniforms['iChannelResolution[0]'], [
    texture?.width || 1, texture?.height || 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0
  ]);
  gl.uniform1fv(uniforms['iChannelTime[0]'], [0, 0, 0, 0]);
  const delta = delay / 1000;
  const date = new Date();
  gl.uniform3f(uniforms.iResolution, width, height, 1);
  gl.uniform1f(uniforms.iTimeDelta, delta * speed);
  gl.uniform1f(uniforms.iFrameRate, 1 / delta);
  gl.uniform1f(uniforms.iLoopDuration, count * delta);
  gl.uniform1f(uniforms.iSampleRate, 44100);
  gl.uniform4f(uniforms.iMouse, 0, 0, 0, 0);
  gl.uniform4f(uniforms.iDate, date.getFullYear(), date.getMonth() + 1, date.getDate(),
    date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds());
  return index => {
    const shaderFrame = startFrame + index * speed;
    gl.uniform1f(uniforms.iTime, shaderFrame * delta);
    gl.uniform1i(uniforms.iFrame, Math.floor(shaderFrame + 1e-8));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  };
}

export function validateShader(code) {
  activeProgram(code);
}
