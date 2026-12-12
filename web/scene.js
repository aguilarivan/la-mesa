import * as T from './three.module.js';
import {stage} from './app.js';
import {roster} from './characters.js';
import {venues} from './venues.js';
import {createBolillero} from './bolillero-3d.js';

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
    return lamp;
  }
  const ambient = new T.HemisphereLight(0xffe5cb,0x6f5145,2.0);
  world.add(ambient);
  const key = light(-4,6,4,0xffc485,2.4);
  light(5,4,1,0x8dacce,.86);
  const rim = light(0,5,-3,0xf6af61,1.4);
  const sky = color=>new T.MeshBasicMaterial({color});
  const lamp = (room,x,y,color)=>ball(room,sky(color),x,y,-2.61,.075,.19,.085);
  const sphere = (room,color,x,y,z,r)=>ball(room,color,x,y,z,r,r,r);
  function chalkboard(room) {
    box(room,0x4c4938,0,2.72,-2.91,6.5,2.15,.16);
    const board = document.createElement('canvas');
    board.width = 768;
    board.height = 256;
    const context = board.getContext('2d');
    context.fillStyle = '#21483f';
    context.fillRect(0,0,768,256);
    context.strokeStyle = '#bdd4af';
    context.lineWidth = 3;
    context.beginPath(); context.moveTo(65,32); context.lineTo(65,209); context.lineTo(333,209);
    context.moveTo(65,186); context.bezierCurveTo(144,195,166,16,309,68); context.stroke();
    context.fillStyle = '#d9ddba';
    context.font = '37px Georgia';
    context.fillText('F = m · a',415,110);
    context.fillText('Σ M = 0',441,173);
    const graphic = new T.CanvasTexture(board);
    graphic.colorSpace = T.SRGBColorSpace;
    box(room,new T.MeshBasicMaterial({map:graphic}),0,2.74,-2.80,6.25,1.91,.026);
    for (const x of [-2.47,2.47]) box(room,sky(0xfff4d6),x,4.08,-2.73,2.14,.083,.16);
  }
  function library(room) {
    for (const x of [-3.38,0,3.38]) {
      box(room,0x291915,x,2.53,-2.86,3.19,4,.17);
      for (const y of [1.07,1.84,2.61,3.38,4.15]) {
        box(room,0x6b3c26,x,y,-2.68,3.18,.095,.35);
        for (let j=0;j<10;j++) {
          const h = .28+((j*13)%7)*.052;
          const tone = [0x6d2632,0x496052,0x655932,0x503e5d,0x304858][j%5];
          box(room,tone,x-1.39+j*.3,y+.05+h*.5,-2.65,.19,h,.12);
          box(room,0xa68552,x-1.39+j*.3,y+.14,-2.574,.16,.012,.02);
        }
      }
    }
    for (const x of [-1.69,1.69]) lamp(room,x,3.05,0xffc676);
  }
  function magic(room) {
    const arch = new T.Shape();
    arch.moveTo(-.72,-1.24); arch.lineTo(.72,-1.24); arch.lineTo(.72,.38);
    arch.quadraticCurveTo(.68,.83,0,1.39);
    arch.quadraticCurveTo(-.68,.83,-.72,.38);
    arch.closePath();
    const windowShape = new T.ShapeGeometry(arch);
    for (const [i,x] of [-2.55,0,2.55].entries()) {
      shape(room,windowShape,sky(0x615c84),x,2.7,-2.74,1.16,1.19,1);
      const glass = [0x686dd6,0xaf6ba9,0x5d98ca][i];
      shape(room,windowShape,sky(glass),x,2.7,-2.71,1,1,1);
      box(room,0x3c3153,x,2.52,-2.66,.078,2.03,.05);
      box(room,0x3c3153,x,2.66,-2.66,1.41,.075,.05);
      sphere(room,sky(0xe8c38f),x,3.22,-2.65,.22);
    }
    for (const x of [-3.55,-1.25,1.25,3.55]) {
      const y = 3.36+Math.cos(x)*.3;
      shape(room,cylinder,0xf4d5a0,x,y,-1.75,.058,.28,.058);
      ball(room,sky(0xffc577),x,y+.205,-1.75,.037,.076,.031);
    }
  }
  function porthole(room,underwater) {
    const background = sky(underwater ? 0x124b58 : 0x0a1026);
    const disk = new T.CircleGeometry(1,72);
    const rimGeo = new T.RingGeometry(.904,1.025,72);
    shape(room,disk,background,0,2.88,-2.87,3.92,1.74,1);
    if (underwater) {
      for (let i=0;i<9;i++) {
        const x = -2.96+i*.71;
        const y = 2.78+.54*Math.sin(i*1.54);
        ball(room,sky(i%3 ? 0x42a19f : 0x79c0a7),x,y,-2.73,.17,.067,.013);
        const tail = box(room,sky(0x31958d),x-.18,y,-2.72,.082,.08,.014);
        tail.rotation.z = Math.PI*.25;
        sphere(room,sky(0x75bcc0),x+.32,y+.36,-2.72,.032);
      }
    } else {
      for (let i=0;i<52;i++) {
        const x = Math.sin(i*37)*3.31, y = Math.cos(i*53)*1.39;
        if ((x/3.7)**2+(y/1.48)**2 < 1) sphere(room,sky(i%5 ? 0x8eafdc : 0xf0e6cd),x,y+2.87,-2.79,i%5 ? .014 : .025);
      }
      ball(room,sky(0x6279b9),1.26,2.96,-2.73,.92,.92,.026);
      const ring = shape(room,new T.RingGeometry(.86,1.17,60),sky(0xbcb1d9),1.27,2.94,-2.69,1.22,.23,1);
      ring.rotation.z = -.32;
    }
    shape(room,rimGeo,underwater ? 0x86784b : 0x899fb8,0,2.88,-2.57,4.01,1.79,1);
    for (const x of [-4.18,4.18]) lamp(room,x,2.82,underwater ? 0x7df7d6 : 0x9acdff);
  }
  function diner(room) {
    for (let row=0;row<4;row++) for (let col=0;col<19;col++) {
      box(room,(row+col)%2 ? 0xd0bca3 : 0x7d3d36,(col-9)*.43,.73+row*.43,-2.78,.405,.405,.076);
    }
    for (const x of [-2.6,0,2.6]) {
      box(room,0x553228,x,2.92,-2.76,1.17,1.32,.16);
      box(room,[0x80756b,0x3c5c53,0x9c6951][Math.round(x/2.6)+1],x,2.92,-2.66,1,1.16,.025);
      box(room,0xebd3ab,x,2.65,-2.63,.55,.082,.025);
      lamp(room,x,4.03,0xffc474);
    }
  }
  const roomBuilders = [chalkboard,library,magic,r=>porthole(r,false),r=>porthole(r,true),diner];
  const rooms = venues.map((venue,i)=>{
    const room = new T.Group();
    box(room,venue.wall,0,2,-3.23,19,8,.25);
    box(room,0x241a17,0,-.1,0,22,.2,18);
    box(room,0x302727,0,.43,-2.99,18,.08,.16);
    roomBuilders[i](room);
    return room;
  });
  let currentVenue = -1;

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
  const counter = box(world,0x42261d,0,1.08,1.08,10,.3,3.35);
  const tabletop = box(world,wood,0,1.25,1.08,10,.14,3.4);
  const edge = box(world,0x5a3221,0,1.17,2.8,10,.12,.09);
  const cloth = document.createElement('canvas');
  cloth.width = cloth.height = 96;
  const brush = cloth.getContext('2d');
  brush.fillStyle = '#dfc1a6'; brush.fillRect(0,0,96,96);
  brush.fillStyle = '#8e2c32a8'; brush.fillRect(0,0,48,96); brush.fillRect(0,0,96,48);
  const checks = new T.CanvasTexture(cloth);
  checks.colorSpace = T.SRGBColorSpace;
  checks.wrapS = checks.wrapT = T.RepeatWrapping;
  checks.repeat.set(12,5);
  const checkered = new T.MeshStandardMaterial({map:checks});
  const seatPositions = [0,-2.34,2.34];
  for (const x of seatPositions) {
    box(world,0x392a27,x,1.53,-.89,.92,1.43,.17);
    box(world,0x6b4d33,x,2.25,-.89,.99,.12,.21);
  }
  const tableColors = [0x64584a,0x42261d,0x4e3b5d,0x4c6579,0x3a625e,0x703235];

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

  // El bolillero se apoya en la mesa, delante de quien preside. app.js lo maneja con stage.bolillero.
  const bolillero = createBolillero(T);
  bolillero.root.position.set(0,1.32,1.95);
  stage.bolillero = {
    show(count) {
      bolillero.setBalls(count);
      if (!bolillero.root.parent) world.add(bolillero.root);
    },
    hide() {
      bolillero.reset();
      if (bolillero.root.parent) world.remove(bolillero.root);
    },
    // Con movimiento reducido, o si no se ve la mesa, la bolilla sale sin animación.
    draw: numbers=>bolillero.draw(numbers,{instant:reduce.matches || !bolillero.root.parent || document.hidden}),
    skip: ()=>bolillero.skip(),
    keep: number=>bolillero.keep(number),
    reset: ()=>bolillero.reset(),
    release: ()=>bolillero.release()
  };
  // La cámara solo se desplaza: mira siempre en la misma dirección, hacia donde haga falta.
  const home = new T.Vector3(0,1.78,0);
  const offset = camera.position.clone().sub(home);
  const view = {target:home.clone(),zoom:1};
  const goal = new T.Vector3();
  function updateCamera(dt) {
    const focus = bolillero.root.parent ? bolillero.focus() : null;
    const zoom = focus ? focus.zoom : 1;
    if (focus) goal.copy(bolillero.root.localToWorld(focus.point));
    else goal.copy(home);
    const k = reduce.matches ? 1 : 1-Math.exp(-dt*3.4);
    view.target.lerp(goal,k);
    view.zoom += (zoom-view.zoom)*k;
    camera.position.copy(view.target).add(offset);
    if (Math.abs(camera.zoom-view.zoom) > 1e-5) {
      camera.zoom = view.zoom;
      camera.updateProjectionMatrix();
    }
    return view.target.distanceToSquared(goal) > 1e-6 || Math.abs(view.zoom-zoom) > 1e-3;
  }
  let cameraMoving = false;
  const lean = models.map(()=>0);
  let previousSeats = '';
  let beat = -1;
  let accentTime = -10;
  let lastFrame = -Infinity;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function frame(now) {
    if (document.hidden || renderer.domElement.hidden || !mount.clientWidth) return;
    const t = now/1000;
    const dt = Math.min(.1,t-lastFrame);
    // La charla y el bolillero mantienen los movimientos rápidos. La espera se dibuja a 30 fps.
    const animating = cameraMoving || bolillero.busy;
    if (!stage.speaking && !stage.asideSpeaking && !animating && t-lastFrame < 1/30) return;
    const gazeBlend = reduce.matches ? 1 : 1-Math.exp(-Math.min(t-lastFrame,.12)*8);
    lastFrame = t;
    if (bolillero.root.parent) bolillero.update(dt);
    cameraMoving = updateCamera(dt);
    if (currentVenue !== stage.venue) {
      if (currentVenue >= 0) world.remove(rooms[currentVenue]);
      currentVenue = stage.venue;
      const venue = venues[currentVenue];
      world.add(rooms[currentVenue]);
      world.background.setHex(venue.wall);
      world.fog.color.setHex(venue.wall);
      key.color.setHex(venue.light);
      rim.color.setHex(venue.light);
      counter.material = edge.material = material(tableColors[currentVenue]);
      tabletop.material = currentVenue === 5 ? checkered : [3,4].includes(currentVenue) ? material(tableColors[currentVenue]) : wood;
    }
    const currentSeats = stage.seats.join(',');
    if (currentSeats !== previousSeats) {
      models.forEach(({root})=>world.remove(root));
      stage.seats.forEach((id,i)=>{
        const {root} = models[id];
        const x = seatPositions[i];
        root.position.set(x,0,-.52);
        root.rotation.y = -x*.056;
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
      const aside = stage.aside === i;
      const talking = (active && stage.speaking) || (aside && stage.asideSpeaking);
      const idle = reduce.matches ? 0 : Math.sin(t*1.8+i*1.2);
      const emphasis = active ? Math.max(0,1-(t-accentTime)*3) : 0;
      const gesture = talking && !reduce.matches ? (.45+.55*Math.sin(t*4.6)) : 0;
      body.position.y = 1.22+.019*idle;
      body.rotation.x = active ? -.065 : .015*idle;
      const target = active ? (stage.aside >= 0 ? stage.aside : stage.lookAt) : aside ? stage.active : stage.aside >= 0 ? stage.aside : stage.active;
      // Mientras gira el bolillero, toda la mesa lo mira.
      const watching = bolillero.watching && Boolean(bolillero.root.parent);
      const gaze = watching ? T.MathUtils.clamp(-seatPositions[i]*.2,-.63,.63) :
        target < 0 ? .04*idle : T.MathUtils.clamp((seatPositions[target]-seatPositions[i])*.17,-.63,.63);
      head.rotation.y = T.MathUtils.lerp(head.rotation.y,gaze-body.parent.rotation.y,gazeBlend);
      lean[id] = T.MathUtils.lerp(lean[id],watching ? .17 : 0,gazeBlend);
      head.rotation.x = .035*idle + lean[id] + (reduce.matches ? 0 : .09*gesture-.11*emphasis);
      head.rotation.z = gesture*(ch.type === 'De cero' ? .13 : .05);
      const level = talking && !aside ? stage.voiceLevel() : null;
      const open = talking ? .026 + (level ?? Math.abs(Math.sin(t*22)))*.061 : .019;
      jaw.position.y = -.145 - (open-.019)*.45;
      mouth.scale.y = open;
      lowerLip.position.y = -.183-open*.58;
      const blink = !reduce.matches && (t+i*1.9)%5.1 < .11;
      eyes.forEach(eye=>{ eye.scale.y = blink ? .12 : 1; });
      arms[0].rotation.x = -gesture*.33;
      arms[1].rotation.x = -.08-gesture*(ch.type === 'Hija de puta' ? .75 : .47);
      arms[1].rotation.z = gesture*.19;
    });
    renderer.render(world,camera);
  }
  function resize() {
    const width = mount.clientWidth, height = mount.clientHeight;
    if (!width || !height) return;
    const aspect = width/height;
    const span = Math.max(3.5,1.86*aspect);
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
