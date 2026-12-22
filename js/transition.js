function createDissolve(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, `
      attribute vec2 position;
      varying vec2 uv;
      void main() {
        uv = position * vec2(.5, -.5) + .5;
        gl_Position = vec4(position, 0., 1.);
      }
    `],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying vec2 uv;
      uniform sampler2D outgoing, incoming;
      uniform vec2 origin, coverA, coverB, focusA, focusB;
      uniform float progress, velocity;

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * .1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 cell = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x),
                   mix(hash(cell + vec2(0., 1.)), hash(cell + 1.), f.x), f.y);
      }
      vec3 color(sampler2D image, vec2 at, float fringe) {
        return vec3(texture2D(image, at + vec2(fringe, 0.)).r,
                    texture2D(image, at).g,
                    texture2D(image, at - vec2(fringe, 0.)).b);
      }
      void main() {
        float swell = sin(progress * 3.14159);
        vec2 grain = uv * vec2(4., 7.);
        float fog = noise(grain) * .72 + noise(grain * 2.8) * .28;
        float edge = mix(-.16, 1.16, progress);
        float mask = smoothstep(fog - .16, fog + .16, edge);
        float seam = mask * (1. - mask) * 4.;
        vec2 drift = vec2(fog - .5, noise(grain + 9.) - .5)
                     * swell * (.017 + .024 * velocity);
        vec2 a = (origin + (uv - origin) / (1. + .23 * progress) + drift - focusA) * coverA + focusA;
        vec2 b = (origin + (uv - origin) / (1. + .10 * (1. - progress)) - drift - focusB) * coverB + focusB;
        float fringe = .004 * seam * swell * velocity;
        vec3 blended = mix(color(outgoing, a, fringe), color(incoming, b, fringe), mask);
        gl_FragColor = vec4(mix(blended, vec3(.13, .19, .16), seam * .14), 1.);
      }
    `]
  ];
  for (const [type, source] of sources) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniforms = Object.fromEntries(
    ['outgoing', 'incoming', 'origin', 'coverA', 'coverB', 'focusA', 'focusB', 'progress', 'velocity']
      .map(name => [name, gl.getUniformLocation(program, name)])
  );
  const textures = [gl.createTexture(), gl.createTexture()];
  gl.uniform1i(uniforms.outgoing, 0);
  gl.uniform1i(uniforms.incoming, 1);
  return {
    prepare(images, x, y) {
      if (gl.isContextLost()) return false;
      const box = canvas.parentElement.getBoundingClientRect();
      const density = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(box.width * density));
      canvas.height = Math.max(1, Math.round(box.height * density));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.origin, x / 100, y / 100);
      images.forEach((image, index) => {
        gl.activeTexture(gl.TEXTURE0 + index);
        gl.bindTexture(gl.TEXTURE_2D, textures[index]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        const ratio = (box.width / box.height) / (image.naturalWidth / image.naturalHeight);
        const [fx, fy] = getComputedStyle(image).objectPosition.split(' ').map(value => parseFloat(value) / 100);
        gl.uniform2f(index ? uniforms.focusB : uniforms.focusA, fx, fy);
        gl.uniform2f(index ? uniforms.coverB : uniforms.coverA, Math.min(1, ratio), Math.min(1, 1 / ratio));
      });
      return gl.getError() === gl.NO_ERROR;
    },
    paint(progress, velocity) {
      if (gl.isContextLost()) return false;
      gl.uniform1f(uniforms.progress, progress);
      gl.uniform1f(uniforms.velocity, velocity);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    }
  };
}
