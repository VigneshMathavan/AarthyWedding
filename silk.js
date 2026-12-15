/* Living silk.
   The dark sheets of the page (the opening, the card screen, the venue, the closing) are cloth, and cloth is never
   quite still. Behind each of them sits a small WebGL canvas that draws slow folds of silk in the page's own deep
   colour. It is drawn at a quarter of the screen's size and stretched (folds are soft, so nothing is lost), which
   keeps it light on a phone.

   - Colours come from the --night* tokens in style.css, so changing the colour there changes the cloth too.
   - A canvas only draws while its section is on screen and the tab is in front, at about 30 frames a second.
   - With reduced motion it draws one still frame. Without WebGL the page keeps its still silk from style.css. */
(() => {
  const hosts = [...document.querySelectorAll('.splash,.hero,.venue,.foot')];
  if (!hosts.length) return;

  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const frag = precision => `precision ${precision} float;
uniform float t;uniform vec3 lo,mid,hi;uniform vec3 dim;
float fold(vec2 p){
  // the cloth hangs on a slant; each pass bends the folds a little more, the way one fold pulls the next
  p=mat2(.80,-.60,.60,.80)*p*2.5;
  for(int i=1;i<5;i++){
    float f=float(i);
    p.x+=.50/f*sin(f*1.30*p.y+t*1.05+f*1.7);
    p.y+=.36/f*cos(f*1.10*p.x+t*.80+f*2.3);
  }
  return sin(p.x*2.0+p.y*.45);
}
void main(){
  // measured from the top left in screen units, so every sheet shows the same cloth at the same size
  vec2 px=vec2(gl_FragCoord.x,dim.y-gl_FragCoord.y)*dim.z;
  float h=.5+.5*fold(px/430.);
  // the body of the cloth, then the narrow line of light along the crest of each fold
  vec3 c=mix(lo,mid,smoothstep(.0,.85,h));
  c+=hi*pow(h,6.)*.30;
  // lit from above, deeper toward the floor
  c*=mix(1.05,.74,(dim.y-gl_FragCoord.y)/dim.y);
  gl_FragColor=vec4(c,1.);
}`;

  // the cloth's colours, read from the page
  const css = getComputedStyle(document.documentElement);
  const token = (name, fallback) => {
    const v = css.getPropertyValue(name).trim() || fallback;
    const m = v.startsWith('#') ? [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)) : v.split(',').map(Number);
    return m.map(n => n / 255);
  };
  const LO = token('--night-deep', '#03140e'), MID = token('--night', '#093024'), HI = token('--night-hi', '22,100,74');

  function sheet(host) {
    const c = document.createElement('canvas');
    c.className = 'silk'; c.setAttribute('aria-hidden', 'true');
    const gl = c.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const high = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision > 0;
    const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, frag(high ? 'highp' : 'mediump'));
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(gl.getUniformLocation(prog, 'lo'), LO);
    gl.uniform3fv(gl.getUniformLocation(prog, 'mid'), MID);
    gl.uniform3fv(gl.getUniformLocation(prog, 'hi'), HI);
    const uT = gl.getUniformLocation(prog, 't'), uDim = gl.getUniformLocation(prog, 'dim');
    host.prepend(c);
    const s = { host, c, on: false, lost: false };
    s.size = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      const k = Math.min(.25, 420 / Math.max(w, h));
      c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k));
      gl.viewport(0, 0, c.width, c.height);
      gl.uniform3f(uDim, c.width, c.height, w / c.width);
    };
    s.paint = time => { gl.uniform1f(uT, time); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    // if the graphics context is taken away, this sheet goes back to the still silk underneath
    c.addEventListener('webglcontextlost', () => { s.lost = true; c.remove(); });
    return s;
  }

  const sheets = hosts.map(sheet).filter(Boolean);
  if (!sheets.length) return;
  document.documentElement.classList.add('silk-on');

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const live = () => sheets.filter(s => s.on && !s.lost && s.host.isConnected);
  let raf = 0, last = 0;
  const frame = now => {
    raf = 0;
    const list = live();
    if (now - last > 30) {            // about 30 frames a second is plenty for cloth
      last = now;
      const time = now / 1000 % 3600;
      list.forEach(s => s.paint(still ? 12 : time));
    }
    if (!still && !document.hidden && list.length) raf = requestAnimationFrame(frame);
  };
  const wake = () => { last = 0; if (!raf) raf = requestAnimationFrame(frame); };

  sheets.forEach(s => s.size());
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(es => { es.forEach(e => { const s = sheets.find(x => x.host === e.target); if (s) s.size(); }); wake(); });
    sheets.forEach(s => ro.observe(s.host));
  } else addEventListener('resize', () => { sheets.forEach(s => s.size()); wake(); });
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => { es.forEach(e => { const s = sheets.find(x => x.host === e.target); if (s) s.on = e.isIntersecting; }); wake(); });
    sheets.forEach(s => io.observe(s.host));
  } else sheets.forEach(s => { s.on = true; });
  document.addEventListener('visibilitychange', wake);
  wake();
})();
