import * as T from './three.module.js';
import {stage} from './app.js';
import {roster} from './characters.js';

const mount = document.getElementById('scene-art');
let renderer;
try {
  renderer = new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
} catch {
  document.getElementById('scene-caption').textContent = 'Vista ilustrada · WebGL no disponible.';
}

if (renderer) {
  const world = new T.Scene();
  world.background = new T.Color(0x201911);
  world.fog = new T.Fog(0x201911,9,18);
  const camera = new T.OrthographicCamera(-4.3,4.3,3.2,-3.2,.1,35);
  camera.position.set(0,3.9,8.4);
  camera.lookAt(0,1.78,0);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  mount.append(renderer.domElement);

  const round = new T.SphereGeometry(1,36,24);
  const block = new T.BoxGeometry(1,1,1);
  const cylinder = new T.CylinderGeometry(1,1,1,28);
  const materials = new Map();
  function material(color) {
    if (!materials.has(color)) materials.set(color,new T.MeshStandardMaterial({color,roughness:.81}));
    return materials.get(color);
  }
  function shape(parent,geometry,color,x,y,z,sx,sy,sz) {
    const object = new T.Mesh(geometry,typeof color === 'number' ? material(color) : color);
    object.position.set(x,y,z);
    object.scale.set(sx,sy,sz);
    parent.add(object);
    return object;
  }
  const ball = (p,c,x,y,z,a,b,d)=>shape(p,round,c,x,y,z,a,b,d);
  const box = (p,c,x,y,z,a,b,d)=>shape(p,block,c,x,y,z,a,b,d);
  function group(parent,x,y,z) {
    const g = new T.Group();
    g.position.set(x,y,z);
    parent.add(g);
    return g;
  }
  function light(x,y,z,color,intensity) {
    const lamp = new T.DirectionalLight(color,intensity);
    lamp.position.set(x,y,z);
    world.add(lamp);
  }
  world.add(new T.HemisphereLight(0xffe5cb,0x6f5145,2.0));
  light(-4,6,4,0xffc485,2.4);
  light(5,4,1,0x8dacce,.86);
  light(0,5,-3,0xf6af61,1.4);

  box(world,0x38261e,0,2,-3.2,19,8,.25);
  box(world,0x241a17,0,-.1,0,22,.2,18);
  for (let i=-5;i<=5;i++) {
    box(world,0x211916,i*1.72,2,-3.04,1.57,5.4,.12);
    box(world,0x4f3625,i*1.72,2,-2.96,1.35,5.15,.065);
    box(world,0x2c241b,i*1.72,2,-2.9,1.22,5,.07);
  }
  for (const y of [.52,1,3.88]) box(world,0x59402a,0,y,-2.82,18,.075,.19);

  const golden = new T.MeshStandardMaterial({color:0xffce83,emissive:0xff982c,emissiveIntensity:1.7});
  for (const x of [-3.5,3.5]) {
    box(world,0x533a23,x,3.03,-2.67,.28,.55,.1);
    ball(world,golden,x,3.18,-2.49,.11,.23,.12);
    const glow = new T.PointLight(0xff8b36,12,5);
    glow.position.set(x,3.18,-2.15);
    world.add(glow);
  }

  const surface = document.createElement('canvas');
  surface.width = 512;
  surface.height = 256;
  const paint = surface.getContext('2d');
  paint.fillStyle = '#68432d';
  paint.fillRect(0,0,512,256);
  for (let i=0;i<290;i++) {
    const y = (i*17.73)%256;
    paint.strokeStyle = i%3 ? '#1c110c20' : '#f4a56424';
    paint.beginPath();
    paint.moveTo(0,y);
    paint.bezierCurveTo(100,y+4*Math.sin(i),300,y+9*Math.cos(i),512,y);
    paint.stroke();
  }
  const texture = new T.CanvasTexture(surface);
  texture.colorSpace = T.SRGBColorSpace;
  const wood = new T.MeshStandardMaterial({map:texture,roughness:.59});
  box(world,0x42261d,0,1.08,1.08,10,.3,3.35);
  box(world,wood,0,1.25,1.08,10,.14,3.4);
  box(world,0x5a3221,0,1.17,2.8,10,.12,.09);

  for (const x of [-2.34,0,2.34]) {
    const paper = box(world,0xbfb091,x+.18,1.328,.93,.62,.014,.49);
    paper.rotation.y = x*.07;
    for (let i=0;i<4;i++) box(world,0x8b7a61,x+.17,1.337,.80+.07*i,.34,.002,.009);
    shape(world,cylinder,0x8d8b74,x-.62,1.406,.74,.09,.19,.09);
    shape(world,cylinder,0xd2c19c,x-.62,1.505,.74,.08,.012,.08);
  }

  function segment(parent,color,from,to,radius) {
    const start = new T.Vector3(...from), end = new T.Vector3(...to);
    const middle = start.clone().lerp(end,.5);
    const mesh = shape(parent,cylinder,color,middle.x,middle.y,middle.z,radius,start.distanceTo(end),radius);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());
    return mesh;
  }
  const features = [
    {jaw:.83,length:1.06,cheek:1.04,brow:.32,hair:'silver',tie:null},
    {jaw:1.10,length:.98,cheek:1.12,brow:-.10,hair:'beard',tie:0x4b5532},
    {jaw:.81,length:1.10,cheek:1.02,brow:-.08,hair:'high',tie:null},
    {jaw:.88,length:1.02,cheek:.98,brow:-.19,hair:'curl',tie:null},
    {jaw:1.16,length:1.10,cheek:.94,brow:.02,hair:'fade',tie:null},
    {jaw:.89,length:1.04,cheek:1.09,brow:.09,hair:'sweep',tie:null},
    {jaw:.94,length:.92,cheek:1.10,brow:-.26,hair:'scruffy',tie:null},
    {jaw:.55,length:1.24,cheek:.91,brow:0,hair:'none',tie:null},
    {jaw:1.02,length:1.03,cheek:1.05,brow:.03,hair:'clown',tie:null}
  ];
  function person(ch,index) {
    const root = new T.Group();
    const body = group(root,0,1.22,0);
    const look = features[index];
    const isLola = look.hair === 'curl';
    const isKid = ch.style === 'kid';
    const isAlien = ch.style === 'alien';
    const isClown = ch.style === 'clown';
    const height = isKid ? .72 : isLola ? .90 : 1;
    box(root,0x432825,0,1.52,-.37,.92,1.49,.16);
    box(root,0x6e4530,0,2.26,-.37,.99,.13,.22);
    const jacket = ch.cloth;
    ball(body,jacket,0,.32,0,.55,.53,.31);
    const shirt = [0x211924,0xb8a486,0x321c29,0x314e65,0x252635,0x2f2222,0xcd902c,0x654979,0x4e1e32][index];
    ball(body,shirt,0,.51,.225,.26,.32,.104);
    for (const side of [-1,1]) {
      const lapel = box(body,jacket,side*.15,.46,.315,.20,.47,.064);
      lapel.rotation.z = side*.38;
    }
    const seam = new T.Color(jacket).multiplyScalar(.61).getHex();
    for (const side of [-1,1]) {
      segment(body,seam,[side*.31,.60,.261],[side*.2,.31,.303],.009);
      const collar = box(body,look.tie ? 0xe1c6a0 : shirt,side*.078,.633,.295,.13,.12,.035);
      collar.rotation.z = side*.4;
    }
    ball(body,0xb69457,.255,.39,.277,.026,.028,.015);
    if (isKid) {
      shape(body,new T.TorusGeometry(.169,.068,12,28),jacket,0,.545,.058,1,.85,.97).rotation.x = .78;
      for (const side of [-1,1]) segment(body,0xdeb275,[side*.072,.562,.322],[side*.092,.308,.317],.012);
    }
    if (isAlien) {
      shape(body,new T.TorusGeometry(.161,.047,12,26),0x765a99,0,.693,.04,1,.67,1).rotation.x = Math.PI/2;
      ball(body,0x95d7bd,.226,.414,.292,.035,.035,.013);
    }
    if (isClown) {
      for (const side of [-1,1]) box(body,0xd89a41,side*.091,.576,.336,.151,.107,.045).rotation.z = side*.25;
      ball(body,0xc47b21,0,.575,.367,.046,.049,.019);
    }
    if (look.tie) box(body,look.tie,0,.43,.331,.06,.28,.031);
    if (isLola) shape(body,new T.TorusGeometry(.16,.033,12,30),jacket,0,.65,.257,1,.37,.85);
    ball(body,ch.skin,0,.75*height,0,.14,.22,.14);
    const head = group(body,0,1.13*height,.04);
    head.scale.set(isLola ? .92 : 1,look.length,isLola ? .96 : 1);
    ball(head,ch.skin,0,isAlien ? .075 : .005,-.035,isAlien ? .367 : .331,isAlien ? .475 : .393,.313);
    const jaw = ball(head,ch.skin,0,-.145,.055,.275*look.jaw,.245,.245);
    const highlight = new T.Color(ch.skin).lerp(new T.Color(0xe8a184),.08).getHex();
    ball(head,highlight,0,-.073,.228,.223,.20,.095);
    if (!isAlien) ball(head,ch.hair,0,.207,-.105,.348,look.hair === 'fade' ? .216 : .245,.26);
    const hairTone = new T.Color(ch.hair).lerp(new T.Color(0xbd8968),.17).getHex();
    for (const side of isAlien ? [] : [-1,1]) {
      ball(head,ch.skin,side*.312,-.035,.015,.069,.111,.074);
      const shade = new T.Color(ch.skin).multiplyScalar(.72).getHex();
      ball(head,shade,side*.351,-.03,.063,.024,.058,.021);
      const cheek = ball(head,highlight,side*.148,-.07,.208,.146*look.cheek,.145,.115);
      cheek.rotation.z = side*.25;
      if (look.hair==='high' || look.hair==='sweep') {
        shape(head,new T.TorusGeometry(.043,.008,9,20),0xbc8b42,side*.345,-.133,.077,1,1.3,1);
      }
      if (look.hair !== 'fade') ball(head,ch.hair,side*.282,.182,.012,.079,.165,.141);
    }
    switch (look.hair) {
      case 'none':
        break;
      case 'scruffy':
        for (let i=0;i<6;i++) {
          const x = (i-2.5)*.094;
          ball(head,i%2 ? hairTone : ch.hair,x,.332-.46*x*x,.158,.079,.086,.149).rotation.z = .55-i*.2;
        }
        break;
      case 'clown':
        for (let i=0;i<16;i++) {
          const angle = i*2.39996;
          const x = Math.cos(angle)*.28, z = Math.sin(angle)*.127;
          ball(head,i%2 ? hairTone : ch.hair,x,.294+(i%4)*.041,z,.106,.112,.106);
        }
        break;
      case 'silver':
      case 'sweep':
        for (let i=0;i<7;i++) {
          const x = (i-3)*.082;
          const left = look.hair === 'sweep';
          const lock = ball(head,i%2 ? hairTone : ch.hair,x,.336+.083*Math.cos(i*.54),.098,
            .12,.07,.196);
          lock.rotation.z = left ? .58 : -.36;
          lock.rotation.y = left ? -.38 : -.16;
        }
        ball(head,ch.hair,look.hair === 'sweep' ? -.245 : .243,.268,.09,.12,.185,.144);
        break;
      case 'high':
      case 'curl': {
        const curly = look.hair === 'curl';
        ball(head,ch.hair,curly ? -.045 : .055,.462,-.167,curly ? .18 : .149,.155,.189);
        for (let i=0;i<7;i++) {
          const x = (i-3)*.077;
          const lock = ball(head,i%2 ? hairTone : ch.hair,x,.33-.41*x*x,.105,.09,.068,.147);
          lock.rotation.z = -.32;
        }
        if (curly) {
          for (const side of [-1,1]) {
            ball(head,hairTone,side*.292,.16,.18,.043,.136,.063).rotation.z = side*.24;
            ball(head,ch.hair,side*.31,.038,.119,.036,.109,.047);
          }
        }
        break;
      }
      default:
        for (let i=0;i<6;i++) {
          const x = (i-2.5)*.083;
          ball(head,i%2 ? hairTone : ch.hair,x,.319-x*x*.4,.095,.091,.065,.15).rotation.z = -.16;
        }
    }
    if (ch.style === 'beard') {
      ball(head,ch.hair,0,-.224,.122,.267,.202,.22);
      ball(head,ch.skin,0,-.108,.295,.171,.096,.061);
    }
    const eyes = [];
    for (const side of [-1,1]) {
      if (isAlien) {
        const eye = group(head,side*.172,.074,.277);
        eye.rotation.z = side*.29;
        ball(eye,0x251531,0,0,0,.142,.080,.079);
        ball(eye,0x807991,-.026,.028,.061,.035,.018,.019);
        eyes.push(eye);
        continue;
      }
      const eye = group(head,side*.134,.041,.285);
      if (isClown) ball(eye,0xe4cdb7,0,0,-.014,.08,.065,.035);
      ball(eye,0xe6d9ca,0,0,0,.071,.033,.025);
      const iris = ch.style==='glasses' ? 0x616451 : ch.style==='beard' ? 0x575b6d : 0x67422f;
      ball(eye,iris,0,.001,.026,.032,.034,.015);
      ball(eye,0x160e0d,0,0,.035,.015,.019,.009);
      ball(eye,0xf9e1be,-.008,.01,.042,.006,.006,.004);
      eyes.push(eye);
      const brow = ball(head,ch.hair,side*.135,.112,.293,.08,.018,.022);
      brow.rotation.z = side*look.brow;
      if (ch.style==='glasses') {
        const x = side*.134, frame = 0x2c2426;
        segment(head,frame,[x-.095,.095,.331],[x+.095,.095,.331],.012);
        segment(head,frame,[x-.082,-.016,.331],[x+.082,-.016,.331],.009);
        for (const edge of [-1,1]) segment(head,frame,[x+edge*.095,.095,.331],[x+edge*.082,-.016,.331],.009);
      }
    }
    if (ch.style==='glasses') box(head,0x372824,0,.051,.332,.105,.017,.021);
    if (!isAlien) {
      ball(head,ch.skin,0,.003,.286,.044,.10,.051);
      ball(head,highlight,0,-.057,.323,.053,.055,.064);
    }
    if (isClown) ball(head,0xb22c35,0,-.054,.387,.072,.071,.064);
    if (isLola) {
      for (let i=0;i<10;i++) {
        const side = i<5 ? -1 : 1;
        ball(head,0xa26147,side*(.10+(i%5)*.027),-.05-(i%2)*.023,.309-(i%5)*.006,.008,.006,.003);
      }
    }
    const mouth = ball(head,0x4a2221,0,-.177,.329,.098,.028,.021);
    const lowerLip = ball(head,0x865344,0,-.199,.332,.078,.017,.017);
    const arms = [-1,1].map(side=>{
      const arm = group(body,side*.44,.45,0);
      const sleeve = ball(arm,jacket,side*.035,-.13,.06,.137,.26,.143);
      sleeve.rotation.z = side*.23;
      const forearm = ball(arm,jacket,-side*.075,-.35,.247,.12,.12,.27);
      forearm.rotation.y = -side*.26;
      ball(arm,0xd9c6ab,-side*.122,-.348,.416,.102,.078,.043);
      ball(arm,ch.skin,-side*.144,-.343,.47,.096,.063,.1);
      for (let finger=0;finger<4;finger++) {
        ball(arm,ch.skin,-side*.144+(finger-1.5)*.041,-.366,.545,.022,.035,.065-Math.abs(finger-1.5)*.009);
      }
      return arm;
    });
    return {root,body,head,jaw,mouth,lowerLip,eyes,arms,ch};
  }

  const models = roster.map(person);
  let previousSeats = '';
  let beat = -1;
  let accentTime = -10;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function frame(now) {
    if (!mount.clientWidth) return;
    const t = now/1000;
    const currentSeats = stage.seats.join(',');
    if (currentSeats !== previousSeats) {
      models.forEach(({root})=>world.remove(root));
      stage.seats.forEach((id,i)=>{
        const {root} = models[id];
        const offset = i-(stage.seats.length-1)/2;
        root.position.set(offset*2.34,0,-.52);
        root.rotation.y = -offset*.13;
        world.add(root);
      });
      previousSeats = currentSeats;
      resize();
    }
    if (beat !== stage.beat) {
      beat = stage.beat;
      accentTime = t;
    }
    stage.seats.forEach((id,i)=>{
      const {body,head,jaw,eyes,mouth,lowerLip,arms,ch} = models[id];
      const active = stage.active === i;
      const talking = active && stage.speaking;
      const idle = reduce.matches ? 0 : Math.sin(t*1.8+i*1.2);
      const emphasis = active ? Math.max(0,1-(t-accentTime)*3) : 0;
      const gesture = talking && !reduce.matches ? (.45+.55*Math.sin(t*4.6)) : 0;
      body.position.y = 1.22+.019*idle;
      body.rotation.x = active ? -.065 : .015*idle;
      head.rotation.y = active ? .04*idle : stage.active < 0 ? .055*idle : (stage.active-i)*.13;
      head.rotation.x = .035*idle + (reduce.matches ? 0 : .09*gesture-.11*emphasis);
      head.rotation.z = gesture*(ch.type === 'De cero' ? .13 : .05);
      const level = talking ? stage.voiceLevel() : null;
      const open = talking ? .026 + (level ?? Math.abs(Math.sin(t*22)))*.061 : .019;
      jaw.position.y = -.145 - (open-.019)*.45;
      mouth.scale.y = open;
      lowerLip.position.y = -.183-open*.58;
      const blink = !reduce.matches && (t+i*1.9)%5.1 < .11;
      eyes.forEach(eye=>{ eye.scale.y = blink ? .12 : 1; });
      arms[0].rotation.x = -gesture*.33;
      arms[1].rotation.x = -.08-gesture*(ch.type === 'Hijo de puta' ? .75 : .47);
      arms[1].rotation.z = gesture*.19;
    });
    renderer.render(world,camera);
  }
  function resize() {
    const width = mount.clientWidth, height = mount.clientHeight;
    if (!width || !height) return;
    const aspect = width/height;
    const minimum = stage.seats.length === 1 ? 3.05 : stage.seats.length === 2 ? 3.5 : 4.19;
    const span = Math.max(minimum,2.26*aspect);
    camera.left = -span;
    camera.right = span;
    camera.top = span/aspect;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);
  }
  new ResizeObserver(resize).observe(mount);
  resize();
  renderer.setAnimationLoop(frame);
  renderer.domElement.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    renderer.domElement.hidden = true;
  });
  renderer.domElement.addEventListener('webglcontextrestored',()=>{ renderer.domElement.hidden = false; });
}
