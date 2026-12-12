// El bolillero 3D: una jaula de alambre que gira con su manivela, con una bolilla numerada
// por cada unidad del programa. scene.js lo apoya sobre la mesa y app.js lo maneja con
// stage.bolillero. La física es simple: gravedad, choques entre bolillas y la pared de la
// jaula, que las arrastra mientras gira.

const R = .23;
const BALL = .036;
const WIRE = .0045;
const AXLE = .33;
const GRAVITY = 9.8;
const STEP = 1/240;
// Radianes por segundo: las bolillas suben con la pared y caen, sin quedar pegadas.
const SPIN = 5.2;
// Dónde mira la cámara en cada momento del sorteo, y con cuánto acercamiento.
const ZOOM = {cage:3.1,cup:5.4};

export function createBolillero(T) {
  const root = new T.Group();
  root.name = 'bolillero';
  const brass = new T.MeshStandardMaterial({color:0xd3a453,metalness:.55,roughness:.3});
  const darkBrass = new T.MeshStandardMaterial({color:0x8f6b31,metalness:.5,roughness:.42});
  const wood = new T.MeshStandardMaterial({color:0x5b3620,roughness:.62});
  const lightWood = new T.MeshStandardMaterial({color:0x7d4c2b,roughness:.55});
  function mesh(geometry,material,parent = root) {
    const object = new T.Mesh(geometry,material);
    parent.add(object);
    return object;
  }

  // La base de madera, con un filo más claro.
  mesh(new T.BoxGeometry(.7,.05,.34),wood).position.y = .025;
  mesh(new T.BoxGeometry(.72,.012,.36),lightWood).position.y = .051;
  // Los parantes de bronce, con su cojinete, sostienen el eje.
  const postX = R+.07;
  for (const side of [-1,1]) {
    mesh(new T.CylinderGeometry(.014,.019,AXLE-.05,14),brass).position.set(side*postX,.05+(AXLE-.05)/2,0);
    mesh(new T.CylinderGeometry(.034,.04,.016,18),darkBrass).position.set(side*postX,.065,0);
    mesh(new T.SphereGeometry(.025,16,12),brass).position.set(side*postX,AXLE,0);
  }
  const axle = mesh(new T.CylinderGeometry(.009,.009,2*postX+.12,10),darkBrass);
  axle.rotation.z = Math.PI/2;
  axle.position.y = AXLE;

  // La jaula gira sobre el eje x: ocho meridianos que pasan por los polos y tres paralelos.
  const cage = new T.Group();
  cage.position.y = AXLE;
  root.add(cage);
  const meridian = new T.TorusGeometry(R,WIRE,6,72);
  for (let i = 0; i < 8; i++) mesh(meridian,brass,cage).rotation.x = i*Math.PI/8;
  for (const angle of [.9,Math.PI/2,Math.PI-.9]) {
    const ring = mesh(new T.TorusGeometry(R*Math.sin(angle),WIRE,6,64),brass,cage);
    ring.rotation.y = Math.PI/2;
    ring.position.x = R*Math.cos(angle);
  }
  for (const side of [-1,1]) {
    const hub = mesh(new T.CylinderGeometry(.03,.03,.02,20),darkBrass,cage);
    hub.rotation.z = Math.PI/2;
    hub.position.x = side*R;
  }
  // La manivela, del lado derecho, gira con la jaula.
  const crankX = postX+.045;
  mesh(new T.BoxGeometry(.012,.13,.022),darkBrass,cage).position.set(crankX,.055,0);
  const handle = mesh(new T.CylinderGeometry(.011,.011,.07,10),brass,cage);
  handle.rotation.z = Math.PI/2;
  handle.position.set(crankX+.035,.11,0);
  const knob = mesh(new T.CylinderGeometry(.017,.017,.05,14),wood,cage);
  knob.rotation.z = Math.PI/2;
  knob.position.set(crankX+.06,.11,0);

  // La bandeja donde cae la bolilla, delante de la jaula.
  const cupZ = R+.13;
  const profile = [[0,0],[.07,0],[.092,.012],[.1,.03],[.104,.033]].map(([x,y])=>new T.Vector2(x,y));
  mesh(new T.LatheGeometry(profile,40),new T.MeshStandardMaterial({color:0xc29148,metalness:.5,roughness:.35,side:T.DoubleSide}))
    .position.set(0,.002,cupZ);

  // Las bolillas viven en un grupo quieto con centro en la jaula: la física no gira con ella.
  const balls = new T.Group();
  balls.position.y = AXLE;
  root.add(balls);
  const ballGeometry = new T.SphereGeometry(BALL,28,18);
  const limit = R-WIRE-BALL;
  // La salida, abajo y adelante: las bolillas pasan entre dos alambres.
  const exitPoint = new T.Vector3(0,-.8,.6).normalize().multiplyScalar(R+BALL*.4);
  // Con dos bolillas en la bandeja, una a cada lado.
  const slots = [-.044,.044];
  const slotAt = x=>new T.Vector3(x,-AXLE+BALL+.006,cupZ);
  // La cara con el número mira a la cámara, que está arriba y adelante.
  const facing = new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.atan2(2.12,8.4));
  const down = new T.Vector3(0,-1,0);
  const scratch = new T.Vector3(), wall = new T.Vector3(), normal = new T.Vector3(), turn = new T.Quaternion();

  /** El número va dos veces, de los dos lados. El 6 y el 9 llevan una raya, como las bolillas de verdad. */
  function numbered(number) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const paint = canvas.getContext('2d');
    paint.fillStyle = '#efe0bf';
    paint.fillRect(0,0,256,128);
    paint.fillStyle = '#dcc394';
    paint.fillRect(0,0,256,12);
    paint.fillRect(0,116,256,12);
    paint.fillStyle = '#6b1f1a';
    paint.font = 'bold '+(number > 9 ? 46 : 56)+'px Georgia, serif';
    paint.textAlign = 'center';
    paint.textBaseline = 'middle';
    for (const x of [64,192]) {
      paint.fillText(String(number),x,66);
      if (number === 6 || number === 9) paint.fillRect(x-13,92,26,4);
    }
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  let items = [], omega = 0, settling = 0, watching = false, cameraOn = null;
  let sequence = [], stepIndex = 0, stepTime = 0, finished = null;

  function scatter(list) {
    for (const item of list) {
      item.p.set((Math.random()*2-1)*limit*.75,-Math.random()*limit*.7,(Math.random()*2-1)*limit*.75);
      item.v.set(0,0,0);
      item.out = false;
      item.mesh.position.copy(item.p);
      item.mesh.quaternion.setFromAxisAngle(scratch.set(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize(),Math.random()*6.3);
    }
  }
  /** Simula sin dibujar, para que las bolillas aparezcan quietas en el fondo de la jaula. */
  function settle(steps) {
    omega = 0;
    for (let i = 0; i < steps; i++) physics(STEP);
    for (const item of items) {
      if (item.out) continue;
      item.v.set(0,0,0);
      item.mesh.position.copy(item.p);
    }
  }

  function physics(h) {
    const live = items.filter(item=>!item.out);
    for (const item of live) {
      item.v.y -= GRAVITY*h;
      item.v.multiplyScalar(1-.6*h);
      item.p.addScaledVector(item.v,h);
    }
    // Choques entre bolillas: se separan y, si se acercaban, rebotan.
    for (let i = 0; i < live.length; i++) for (let j = i+1; j < live.length; j++) {
      const a = live[i], b = live[j];
      normal.subVectors(b.p,a.p);
      const distance = normal.length();
      if (distance >= 2*BALL || distance === 0) continue;
      normal.divideScalar(distance);
      const overlap = 2*BALL-distance;
      a.p.addScaledVector(normal,-overlap/2);
      b.p.addScaledVector(normal,overlap/2);
      const approach = scratch.subVectors(a.v,b.v).dot(normal);
      if (approach > 0) {
        a.v.addScaledVector(normal,-approach*.78);
        b.v.addScaledVector(normal,approach*.78);
      }
    }
    // La pared: las bolillas rebotan y, si la jaula gira, la pared las arrastra.
    const grip = 1-Math.exp(-28*h);
    for (const item of live) {
      const distance = item.p.length();
      if (distance <= limit) continue;
      normal.copy(item.p).divideScalar(distance);
      item.p.copy(normal).multiplyScalar(limit);
      const outward = item.v.dot(normal);
      if (outward > 0) item.v.addScaledVector(normal,-1.35*outward);
      // La velocidad de la pared en ese punto es ω × p, con ω sobre el eje x.
      wall.set(0,-omega*item.p.z,omega*item.p.y);
      wall.addScaledVector(normal,-wall.dot(normal));
      scratch.copy(item.v).addScaledVector(normal,-item.v.dot(normal)).sub(wall);
      item.v.addScaledVector(scratch,-grip);
    }
  }

  /** Al moverse, cada bolilla gira como si rodara. */
  function roll(item,h) {
    const speed = item.v.length();
    scratch.crossVectors(item.v,down);
    if (speed < 1e-4 || scratch.lengthSq() < 1e-10) return;
    turn.setFromAxisAngle(scratch.normalize(),speed*h/BALL);
    item.mesh.quaternion.premultiply(turn);
  }

  function setBalls(count) {
    if (count === items.length) return;
    for (const item of items) {
      balls.remove(item.mesh);
      item.mesh.material.map.dispose();
      item.mesh.material.dispose();
    }
    items = Array.from({length:count},(_,i)=>{
      const ball = new T.Mesh(ballGeometry,new T.MeshStandardMaterial({map:numbered(i+1),roughness:.42}));
      balls.add(ball);
      return {mesh:ball,number:i+1,p:new T.Vector3(),v:new T.Vector3(),out:false};
    });
    scatter(items);
    settle(360);
  }

  function finish() {
    sequence = [];
    stepIndex = stepTime = 0;
    omega = 0;
    watching = false;
    const done = finished;
    finished = null;
    done?.();
  }
  /** La bolilla queda en la bandeja, con el número hacia vos. */
  function place(item,x) {
    item.out = true;
    item.v.set(0,0,0);
    item.p.copy(slotAt(x));
    item.mesh.position.copy(item.p);
    item.mesh.quaternion.copy(facing);
  }
  const ease = k=>k*k*(3-2*k);
  function enter(step) {
    if (step.kind === 'extract') {
      step.item.out = true;
      cameraOn = 'cup';
    }
    if (step.kind === 'extract' || step.kind === 'move') {
      step.from = step.item.p.clone();
      step.turnFrom = step.item.mesh.quaternion.clone();
    }
  }
  function animate(step,u) {
    const {item} = step;
    const target = slotAt(step.slot);
    if (step.kind === 'move') item.p.lerpVectors(step.from,target,ease(u));
    else if (u < .3) item.p.lerpVectors(step.from,exitPoint,ease(u/.3));
    else if (u < .82) {
      // De la salida a la bandeja, acelerando como al caer.
      const k = (u-.3)/.52, g = .4*k+.6*k*k;
      const control = scratch.addVectors(exitPoint,target).multiplyScalar(.5);
      control.y += .05;
      control.z += .04;
      item.p.set(0,0,0).addScaledVector(exitPoint,(1-g)**2).addScaledVector(control,2*(1-g)*g).addScaledVector(target,g*g);
    } else {
      // Un pique chiquito al llegar.
      const k = (u-.82)/.18;
      item.p.copy(target);
      item.p.y += .018*Math.abs(Math.sin(k*Math.PI*1.5))*(1-k);
    }
    item.mesh.position.copy(item.p);
    item.mesh.quaternion.slerpQuaternions(step.turnFrom,facing,ease(Math.min(1,u*1.25)));
  }

  /** Gira, saca las bolillas pedidas y las deja en la bandeja. Se cumple cuando están a la vista. */
  function draw(numbers,{instant = false} = {}) {
    reset();
    const drawn = numbers.map(number=>items.find(item=>item.number === number)).filter(Boolean);
    const xs = drawn.length > 1 ? slots : [0];
    return new Promise(resolve=>{
      finished = resolve;
      if (instant || !drawn.length) {
        drawn.forEach((item,i)=>place(item,xs[i]));
        settle(120);
        cameraOn = 'cup';
        finish();
        return;
      }
      sequence = drawn.flatMap((item,i)=>[
        {kind:'spin',duration:i ? 1.3 : 2.9},
        {kind:'extract',item,slot:xs[i],duration:1.05}
      ]);
      sequence.push({kind:'present',duration:.45});
      stepIndex = stepTime = 0;
      watching = true;
      cameraOn = 'cage';
      enter(sequence[0]);
    });
  }

  /** Termina el sorteo enseguida: las bolillas que faltaban caen a la bandeja. */
  function skip() {
    if (!sequence.length) return;
    for (const step of sequence.slice(stepIndex)) {
      if (step.kind === 'extract' || step.kind === 'move') place(step.item,step.slot);
    }
    settle(180);
    cameraOn = 'cup';
    finish();
  }

  /** De dos bolillas, la elegida va al centro de la bandeja y la otra vuelve a la jaula. */
  function keep(number) {
    skip();
    const chosen = items.find(item=>item.number === number && item.out);
    for (const item of items) {
      if (!item.out || item === chosen) continue;
      item.out = false;
      item.p.copy(exitPoint).multiplyScalar(.8);
      item.v.set(0,.4,-.5);
      settling = Math.max(settling,1.6);
    }
    if (!chosen || Math.abs(chosen.p.x) < 1e-3) return;
    sequence = [{kind:'move',item:chosen,slot:0,duration:.4}];
    stepIndex = stepTime = 0;
    enter(sequence[0]);
  }

  /** Todas las bolillas vuelven a la jaula para otro sorteo. */
  function reset() {
    if (sequence.length) finish();
    const back = items.filter(item=>item.out);
    if (back.length) {
      scatter(back);
      settle(240);
    }
    cameraOn = null;
  }

  /** Avanza la animación. Devuelve si hace falta dibujar con fluidez. */
  function update(dt) {
    dt = Math.min(dt,.1);
    const step = sequence[stepIndex];
    if (step?.kind === 'spin') {
      omega = SPIN*Math.min(1,stepTime/.5)*Math.min(1,Math.max(0,(step.duration-stepTime)/.7));
    } else omega = 0;
    cage.rotation.x += omega*dt;
    const moving = sequence.length > 0 || settling > 0;
    if (moving) {
      const steps = Math.min(24,Math.max(1,Math.ceil(dt/STEP)));
      for (let i = 0; i < steps; i++) physics(dt/steps);
      for (const item of items) {
        if (item.out) continue;
        roll(item,dt);
        item.mesh.position.copy(item.p);
      }
      settling = Math.max(0,settling-dt);
    }
    if (step && (step.kind === 'extract' || step.kind === 'move')) animate(step,Math.min(1,stepTime/step.duration));
    if (step) {
      stepTime += dt;
      if (stepTime >= step.duration) {
        if (step.kind === 'extract' || step.kind === 'move') animate(step,1);
        stepIndex++;
        stepTime = 0;
        if (sequence[stepIndex]) enter(sequence[stepIndex]);
        else if (finished) finish();
        else sequence = [];
      }
    }
    return moving;
  }

  /** El punto de la escena que la cámara tiene que mirar, o null para la vista de la mesa. */
  function focus() {
    if (cameraOn === 'cage') return {point:new T.Vector3(0,AXLE-.03,0),zoom:ZOOM.cage};
    if (cameraOn === 'cup') return {point:new T.Vector3(0,BALL+.02,cupZ),zoom:ZOOM.cup};
    return null;
  }

  return {
    root,setBalls,draw,skip,keep,reset,update,focus,
    /** La cámara vuelve a la mesa; el bolillero se queda donde está. */
    release() { cameraOn = null; },
    get count() { return items.length; },
    get busy() { return sequence.length > 0 || settling > 0; },
    get watching() { return watching; }
  };
}
