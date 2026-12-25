/** A slow daytime sky. One small shader, drawn at half size, and only while it can be seen. */
const FRAME_MS = 40;
const SCALE = 0.5;
const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAGMENT = `precision highp float;
uniform vec2 size;uniform float time;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float cloud(vec2 p){float v=0.,a=.5;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<6;i++){v+=a*noise(p);p=m*p*2.03+7.1;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/size;float up=uv.y;
  vec3 high=vec3(.565,.745,.892),mid=vec3(.765,.866,.937),low=vec3(.957,.965,.973);
  vec3 sky=mix(low,mid,smoothstep(.0,.45,up));sky=mix(sky,high,smoothstep(.4,1.,up));
  // Clouds get flatter and closer together towards the horizon, as real ones do.
  float far=1./(.32+up*.9);
  vec2 q=vec2((uv.x-.5)*size.x/size.y*1.25*far,far*2.3)+vec2(time*.012,0.);
  vec2 bend=vec2(cloud(q*1.3+3.),cloud(q*1.3+11.));
  float d=cloud(q*1.5+bend*.9);
  float shape=smoothstep(.47,.74,d);
  float lit=clamp((d-cloud(q*1.5+bend*.9+vec2(.10,-.14)))*3.2+.62,0.,1.);
  vec3 white=mix(vec3(.80,.865,.922),vec3(1.,.995,.985),lit);
  sky=mix(sky,white,shape*.9*smoothstep(.02,.2,up)*(1.-.35*smoothstep(.75,1.,up)));
  sky+=(hash(gl_FragCoord.xy)-.5)*.012;
  gl_FragColor=vec4(sky,1.);
}`;

export function drawSky(canvas: HTMLCanvasElement): () => void {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  // Without WebGL the gradient behind the canvas stays.
  if (!gl) return () => {};
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return () => {};
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return () => {};
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const [size, time] = [gl.getUniformLocation(program, "size"), gl.getUniformLocation(program, "time")];
  const isStill = matchMedia("(prefers-reduced-motion: reduce)");
  let isSeen = false;
  let frame = 0;
  let drawnAt = 0;

  function paint(now: number) {
    const [width, height] = [Math.round(canvas.clientWidth * SCALE), Math.round(canvas.clientHeight * SCALE)];
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
    gl!.viewport(0, 0, width, height);
    gl!.uniform2f(size, width, height);
    gl!.uniform1f(time, 60 + now / 1000);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }
  function tick(now: number) {
    if (now - drawnAt >= FRAME_MS) { drawnAt = now; paint(isStill.matches ? 0 : now); canvas.dataset.ready = ""; }
    frame = isSeen && !isStill.matches ? requestAnimationFrame(tick) : 0;
  }
  const wake = () => { if (isSeen && !frame) frame = requestAnimationFrame(tick); };
  const watcher = new IntersectionObserver(([entry]) => { isSeen = entry.isIntersecting; wake(); });
  const onResize = () => { drawnAt = 0; wake(); };
  watcher.observe(canvas);
  addEventListener("resize", onResize);
  return () => { watcher.disconnect(); removeEventListener("resize", onResize); cancelAnimationFrame(frame); };
}
