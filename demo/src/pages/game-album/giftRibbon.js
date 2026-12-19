import * as THREE from 'three';

// Attach the bow to the moving lid and the two lower bands to the stationary walls.
export function giftRibbon(root, hinge, material) {
  const group = new THREE.Group();
  hinge.add(group);
  const body = new THREE.Group();
  root.add(body);
  function band(parent, w, h, d, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
    mesh.position.set(x,y,z);
    mesh.castShadow = true;
    parent.add(mesh);
  }
  band(body,.31,1.45,.018,0,.66,1.082);
  band(body,.018,1.45,.31,1.683,.66,0);
  band(group,.31,.238,2.27,0,.08,1.075);
  band(group,3.5,.23,.31,0,.08,1.075);

  // Two flattened fabric loops. Keep the knot clear of the inner photographs.
  for (const sign of [-1,1]) {
    const shape = new THREE.Shape();
    shape.moveTo(0,0);
    shape.bezierCurveTo(.4,.68,1.03,.56,.81,.22);
    shape.bezierCurveTo(.68,0,.21,-.04,0,0);
    const hole = new THREE.Path();
    hole.moveTo(.1,.035);
    hole.bezierCurveTo(.35,.03,.68,.08,.76,.24);
    hole.bezierCurveTo(.92,.49,.48,.6,.1,.035);
    shape.holes.push(hole);
    const loop = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth:.19,bevelThickness:.012,bevelSize:.012,bevelSegments:2
    }), material);
    loop.scale.x = sign;
    loop.position.set(0,.26,.99);
    loop.rotation.y = -.18*sign;
    loop.castShadow = true;
    group.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(.16,16,12),material);
  knot.position.set(0,.32,1.07);
  group.add(knot);
  return visible => { group.visible = body.visible = visible; };
}
