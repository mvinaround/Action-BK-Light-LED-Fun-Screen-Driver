const groups = {
  'Water and light': {
    'Electric tide': ['071329', '16e9d8', '6272ff', `
      float y = .17 * sin(7. * p.x + t) + .09 * cos(15. * p.x - 2. * t);
      float a = glow(p.y - y, 13.);
      float b = glow(p.y + y + .15, 20.);
    `],
    'Glass caustics': ['071e39', '60ffed', '2866ff', `
      vec2 q = p * 5. + .8 * vec2(sin(t + p.y * 5.), cos(t - p.x * 2.));
      float a = pow(.5 + .5 * sin(q.x + q.y), 7.);
      float b = pow(.5 + .5 * sin(q.x - q.y + t), 6.);
    `],
    'Rain on glass': ['121228', '99cbff', '8963ff', `
      float lane = floor(uv.x * 24.);
      float drop = fract(uv.y + hash(lane) + u * (1. + mod(lane, 3.)));
      float x = abs(fract(uv.x * 24.) - .5);
      float a = glow(x, 6.) * exp(-drop * 8.);
      float b = .28 * glow(p.y + .15, 5.) * (.6 + .4 * cos(lane + t));
    `],
    'Deep current': ['031b1e', '17be96', 'c5f96f', `
      float wave = sin(p.x * 4. - t) * .19 + sin(9. * p.x + t) * .07;
      float a = .70 * (1. - smoothstep(-.20, .04, p.y - wave));
      float b = .85 * glow(p.y - wave, 15.) * (.5 + .5 * sin(10. * p.x + t));
    `],
    'Ripple pool': ['151b3b', '77cfff', 'dd98ff', `
      float d = length(p - vec2(.64 * cos(t), .13 * sin(t)));
      float e = length(p + vec2(.70 * cos(t), .18 * sin(t)));
      float a = stripe(d * 3. - u) * exp(-d * .8);
      float b = stripe(e * 2.8 - u) * exp(-e * 1.0);
    `]
  },
  'Space and sky': {
    'Pulsar': ['060820', '9db8ff', 'fca5ff', `
      float d = length(p);
      float a = glow(d - (.17 + .045 * sin(t)), 13.) + .42 * glow(d, 6.);
      float b = stripe(d * 2.5 - u) * exp(-d) * (.55 + .45 * cos(t));
    `],
    'Comet trail': ['050c25', 'cdf8ff', '4b8aff', `
      float x = fract(uv.x - u + .5) - .5;
      float y = p.y - .19 * sin(t);
      float a = glow(length(vec2(x * 7., y)), 20.);
      float b = step(x, 0.) * exp(x * 9.) * glow(y + x * 1.0, 15.);
    `],
    'Binary suns': ['1d0b1c', 'ff9d49', 'b983ff', `
      vec2 center = vec2(.53 * cos(t), .23 * sin(t));
      float a = 1. - smoothstep(.16, .29, length(p - center));
      float b = 1. - smoothstep(.09, .20, length(p + center));
    `],
    'Meteor shower': ['070b20', 'd4eaff', 'ffb07d', `
      vec2 q = vec2(uv.x * 12. + uv.y * 1.4, uv.y + u * 2.);
      float lane = floor(q.x);
      float tail = fract(q.y + hash(lane));
      float a = glow(fract(q.x) - .5, 8.) * exp(-tail * 9.);
      float b = glow(fract(q.x + .5) - .5, 10.) * exp(-fract(q.y + hash(lane + 21.)) * 14.);
    `],
    'Eclipse glow': ['12081e', 'ff6240', 'ffe89b', `
      vec2 q = p - vec2(.31 * sin(t), 0.);
      float d = length(q);
      float edge = d - .32;
      float a = glow(edge, 9.) * (.55 + .45 * sin(atan(q.y, q.x + .00001) * 3. + t));
      float b = glow(edge, 25.) * (.85 + .15 * cos(t));
    `]
  },
  'Neon city': {
    'Afterhours skyline': ['110d28', '504aaf', 'ffd06d', `
      float col = floor(uv.x * 23.);
      float roof = .19 + hash(col) * .49;
      float a = step(uv.y, roof) * (.35 + .62 * hash(col + 3.));
      float b = a * step(.56, fract(uv.y * 7.)) * step(.30, fract(uv.x * 46.)) *
        step(.30, .5 + .5 * cos(t + hash(col) * 20.));
    `],
    'Metro window': ['13192f', '4d9dff', 'fda64d', `
      float a = stripe((uv.x + .027 * sin(uv.y * 6.)) * 6. - u * 4.) *
        (1. - smoothstep(.19, .45, abs(p.y)));
      float b = stripe(uv.x * 13. - u * 9.) * glow(p.y + .28, 12.);
    `],
    'Neon alley': ['15091e', 'fc3bb2', '36ffe2', `
      float z = 1. / (abs(p.y) + .24);
      float a = stripe(z * 1.4 - u * 3.) * smoothstep(.05, .26, abs(p.y));
      float b = stripe(p.x * z * 1.7) * smoothstep(.01, .22, abs(p.y)) * (.72 + .28 * cos(t));
    `],
    'Traffic ribbon': ['1b1022', 'ff4345', 'ffa93b', `
      float a = glow(p.y - .19, 14.) * pow(.5 + .5 * cos(uv.x * 32. * TAU - t * 7.), 6.);
      float b = glow(p.y + .16, 11.) * pow(.5 + .5 * cos(uv.x * 21. * TAU + t * 4.), 7.);
    `],
    'Window signs': ['171136', 'ff68dc', '61e6ff', `
      vec2 q = vec2(uv.x * 9., uv.y * 2.);
      float col = floor(q.x) + 10. * floor(q.y);
      vec2 d = abs(fract(q) - .5);
      float a = (1. - smoothstep(.32, .43, max(d.x, d.y))) * (.2 + .75 * hash(col));
      float b = glow(max(d.x, d.y) - .36, 16.) * (.25 + .75 * pow(.5 + .5 * cos(t + col), 3.));
    `]
  },
  'Geometric loops': {
    'Kinetic checker': ['15132c', 'b686ff', '46f2db', `
      vec2 z = p + .11 * vec2(cos(t), sin(t));
      vec2 cell = floor(z * 5.);
      float a = mod(cell.x + cell.y, 2.) * .57;
      float b = glow(fract(z.x * 5.) - .5, 9.) * glow(fract(z.y * 5.) - .5, 9.);
    `],
    'Diamond weave': ['180a26', 'fa719d', '88d8ff', `
      float a = stripe((p.x + p.y) * 3.1 + u);
      float b = stripe((p.x - p.y) * 3.1 - u) * (.5 + .5 * cos(t + p.x));
    `],
    'Pinwheel corridor': ['101228', 'ffb860', 'f66098', `
      vec2 q = vec2(fract(uv.x * 4.) - .5, p.y);
      float theta = atan(q.y, q.x + .00001);
      float a = smoothstep(.16, .8, sin(theta * 5. + t));
      float b = glow(length(q) - .28, 17.);
    `],
    'Nested tiles': ['101d28', '62f0b1', 'fac876', `
      vec2 q = abs(fract(vec2(uv.x * 8. - u, uv.y * 2.)) - .5);
      float d = max(q.x, q.y);
      float a = glow(d - .34 - .055 * sin(t), 17.);
      float b = glow(d - .13, 17.) * (.6 + .4 * cos(t + p.x * 4.));
    `],
    'Woven chevrons': ['180b30', 'eb6cff', '7e94ff', `
      float v = abs(fract(uv.x * 7.) - .5);
      float a = stripe(uv.y * 3. - v * 3. - u);
      float b = stripe(uv.y * 3. + v * 3. + u) * .5;
    `]
  },
  'Nature and terrain': {
    'Paper mountains': ['1b203a', 'ce97eb', '6ce0cd', `
      float ridge = .47 + .20 * abs(sin(uv.x * TAU * 3. + t)) + .07 * cos(uv.x * TAU * 9. - t);
      float ridge2 = .24 + .17 * abs(sin(uv.x * TAU * 4. - t));
      float a = step(uv.y, ridge) * .48 + glow(uv.y - ridge, 23.) * .4;
      float b = step(uv.y, ridge2) * .68;
    `],
    'Dune contours': ['20130e', 'ed8c46', 'ffce83', `
      float waves = p.y * 4. + .44 * sin(p.x * 3.5 + t) + .31 * sin(p.x * 1.6 - t);
      float a = .25 + .38 * (.5 + .5 * sin(waves * TAU));
      float b = stripe(waves) * (.62 + .38 * sin(p.x * 3. - t));
    `],
    'Reed silhouettes': ['102533', '72ddd2', '216e6d', `
      float bending = p.y * .21 * cos(t + 2. * p.x);
      float stalk = fract(uv.x * 29. + bending);
      float height = .30 + .55 * hash(floor(uv.x * 29. + bending));
      float a = .25 + .55 * glow(uv.y - .63, 3.);
      float b = step(uv.y, height) * glow(stalk - .5, 9.);
    `],
    'Firefly field': ['111e1c', 'd7fa82', '56d489', `
      vec2 q = vec2(uv.x * 18., uv.y * 4.);
      vec2 cell = floor(q);
      float seed = hash(cell.x + cell.y * 19.);
      vec2 d = fract(q) - .5 - .16 * vec2(cos(t + seed * TAU), sin(t + seed * TAU));
      float a = glow(length(d), 7.) * pow(.5 + .5 * cos(t + seed * TAU), 3.);
      float b = .38 * glow(p.y + .40, 4.) * (.6 + .4 * cos(p.x * 4. - t));
    `],
    'Lava fissures': ['240812', 'ff4a14', 'ffb54d', `
      float contour = sin(p.x * 6. + t) * cos(p.y * 9. + t) + .52 * sin(p.x * 9. - p.y * 7. - t);
      float a = glow(contour, 3.6);
      float b = glow(contour, 9.) * smoothstep(-.7, .65, sin(p.x * 8. + t));
    `]
  },
  'Particles and pixels': {
    'Confetti fall': ['140f2a', 'dd63fc', 'fdd461', `
      vec2 q = vec2(uv.x * 23., uv.y + u);
      float lane = floor(q.x);
      float y = fract(q.y + hash(lane));
      float tile = (1. - smoothstep(.22, .40, abs(fract(q.x) - .5))) *
        (1. - smoothstep(.035, .10, abs(y - .5)));
      float a = tile * step(.44, hash(lane + 2.));
      float b = tile - a;
    `],
    'Pixel embers': ['170c21', 'ff6e35', 'ffc17d', `
      vec2 q = vec2(uv.x * 28., uv.y - u * 2.);
      float lane = floor(q.x);
      float spark = glow(fract(q.y + hash(lane + 4.)) - .5, 20.) *
        glow(fract(q.x) - .5, 7.);
      float a = spark * (1. - uv.y);
      float b = spark * uv.y * .85;
    `],
    'Bubble stream': ['092236', '58cfff', 'aef2db', `
      vec2 q = vec2(uv.x * 12., uv.y * 3. - u * 3.);
      float lane = floor(q.x);
      vec2 d = vec2(fract(q.x) - .5, fract(q.y + hash(lane)) - .5);
      float a = glow(length(d) - .22, 18.) * (.4 + .6 * hash(lane));
      float b = glow(length(d + vec2(.12, -.10)), 16.);
    `],
    'Snow drift': ['111c37', 'e4faff', '799ef4', `
      vec2 q = vec2(uv.x * 21. + .3 * sin(uv.y * 6. + t), uv.y * 5. + u * 5.);
      float lane = floor(q.x);
      float a = glow(length(vec2(fract(q.x) - .5, fract(q.y + hash(lane)) - .5)), 10.);
      float b = .35 * glow(p.y + .4, 4.);
    `],
    'Data packets': ['091b25', '31f0a3', '57a7ff', `
      float lane = floor(uv.y * 5.);
      float head = fract(uv.x + hash(lane) - u * (1. + mod(lane, 2.)));
      float a = step(head, .17) * step(.21, fract(uv.y * 5.));
      float b = step(head, .045) * step(.21, fract(uv.y * 5.)) * (.5 + .5 * sin(t + lane));
    `]
  },
  'Retro displays': {
    'Phosphor scan': ['061e17', '73f998', 'cbff8d', `
      float a = .25 * step(.5, fract(uv.y * 8.)) + stripe(uv.y * 2. - u) * .7;
      float b = stripe(uv.x * 11.) * stripe(uv.y * 2. - u);
    `],
    'Test card shift': ['141323', 'fe6fb8', '9ff591', `
      float index = floor(fract(uv.x + u) * 8.);
      float heightBand = step(.26, uv.y);
      float a = (.25 + .66 * hash(index + 11.)) * heightBand;
      float b = (.25 + .64 * hash(index + 2.)) * (1. - heightBand) + .22 * mod(index, 2.);
    `],
    'Oscilloscope trace': ['061c20', '54ffcf', 'c1ffb7', `
      float wave = .22 * sin(p.x * 7. - t) * cos(p.x * 2.2 + t);
      float a = glow(p.y - wave, 19.);
      float b = .20 * (stripe(p.x * 4.) + stripe(p.y * 4.)) + .52 * glow(p.y - wave, 40.);
    `],
    'Cassette reels': ['21152c', 'ffbd72', 'ee79bd', `
      vec2 q = vec2(abs(p.x) - .78, p.y);
      float d = length(q);
      float theta = atan(q.y, q.x + .00001);
      float a = glow(d - .32, 18.) + step(d, .28) * .35;
      float b = step(d, .24) * pow(.5 + .5 * cos(theta * 4. + t), 5.) + .26 * glow(p.y + .32, 17.);
    `],
    'Tape tracking': ['1f132b', 'c2a7f8', '7dd7ff', `
      float row = floor(uv.y * 16.);
      float displacement = .15 * sin(row * 2.3 + t);
      float a = stripe(uv.x * 9. + displacement * 6. + u) * (.3 + .7 * hash(row));
      float b = .55 * stripe(uv.y * 3. - u * 2.) * hash(row + 5.);
    `]
  },
  'Soft gradients': {
    'Peach haze': ['2c1030', 'fa8a89', 'fdf194', `
      float a = .82 * exp(-1.5 * length(p - vec2(.6 * sin(t), -.18)));
      float b = .65 * exp(-2.2 * length(p + vec2(.9 * cos(t), .12)));
    `],
    'Lavender drift': ['211f52', 'bd9cff', '72c4ff', `
      float a = .43 + .26 * cos(uv.x * TAU + t + p.y * 3.);
      float b = .60 * smoothstep(-.46, .40, p.y + .18 * cos(p.x - t));
    `],
    'Seafoam wash': ['0d3036', '72e9bf', 'b4f48c', `
      float a = .57 * smoothstep(-.65, .60, p.y + .32 * sin(p.x * 1.7 - t));
      float b = .59 * exp(-4. * abs(p.y - .19 * cos(p.x * 2.5 + t)));
    `],
    'Amber hour': ['291424', 'e18447', 'ffd985', `
      float a = .58 * (1. - smoothstep(-.38, .36, p.y + .18 * sin(t)));
      float b = .80 * exp(-2.8 * length(p - vec2(.48 * sin(t), -.27)));
    `],
    'Indigo ink': ['120a27', '7267ff', 'e183d9', `
      float z = sin(uv.x * 8. + t) + sin(p.y * 5. + p.x - t);
      float a = .74 * smoothstep(-1.4, .87, z);
      float b = .60 * smoothstep(.10, 1.85, cos(p.x * 2. + t) + cos(p.y * 8. - t));
    `]
  }
};

function glColor(hex) {
  const values = hex.match(/../g).map(channel => (parseInt(channel, 16) / 255).toFixed(4));
  return `vec3(${values.join(', ')})`;
}

function makeShader([background, primary, accent, body]) {
  return `const float TAU = 6.28318530718;
float glow(float distance, float width) { return exp(-abs(distance) * width); }
float stripe(float value) { return 1. - smoothstep(.01, .23, abs(fract(value) - .5)); }
float hash(float n) { return fract(sin(n * 127.1 + 11.7) * 43758.5453); }
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;
    vec2 p = (fragCoord - .5 * iResolution.xy) / iResolution.y;
    float u = fract(iTime / iLoopDuration);
    float t = u * TAU;
    ${body.trim()}
    vec3 base = ${glColor(background)};
    vec3 color = mix(base, ${glColor(primary)}, clamp(a, 0., 1.));
    color = mix(color, ${glColor(accent)}, clamp(b, 0., 1.));
    fragColor = vec4(color, 1.);
}`;
}

export const shaderGroups = Object.fromEntries(Object.entries(groups).map(([group, entries]) => [
  group, Object.keys(entries)
]));
export const libraryShaders = Object.fromEntries(Object.values(groups).flatMap(entries =>
  Object.entries(entries).map(([name, pattern]) => [name, makeShader(pattern)])
));
