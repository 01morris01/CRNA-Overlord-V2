/** xr_lx_screen.js: a small flat screen in the room that shows the airway picture while a laryngoscope blade is in the patient's mouth,
 *  in an XR session only (the flat page makes the whole window that picture instead: js/or_tube.js opView). The picture is drawn by
 *  js/or_view.js (xrScreen) from the same eye, through the same mouth portal, with the same blade, tube and lamp, as the flat page's.
 *
 *  WHAT IT IS, SAID PLAINLY. A direct laryngoscope has no screen: the operator looks along the blade with one eye. A headset cannot
 *  put the eye there, so this panel is a TEACHING DISPLAY: a drawing convention, not a video laryngoscope's camera. Its bezel says so.
 *  It is NOT framed as a video laryngoscope (that would show the view from a camera on the blade's tip, wide-angle, a different picture from
 *  the one the grade is read from). Engineering assumption, needing faculty review: that a student who has the picture of the airway
 *  beside the patient can learn from it what the line of sight along the blade would show.
 *
 *  PLACE. About 0.30 m wide, standing over the patient's chest (the chest landmark of the figure, raised and tilted back toward the
 *  operator's head) so that someone at the head of the bed sees it by glancing down the length of the patient, not by turning. It is put
 *  where it stands each time the blade comes into the mouth, from where the head is at that moment, and then does not move (a picture that
 *  follows the head cannot be looked at). Engineering assumption; the distance and the height are the numbers in PLACE.
 */
import * as THREE from 'three';

export const PLACE = { widthM: 0.30, bezelM: 0.016, labelM: 0.055, chestUpM: 0.27, towardFeetM: 0.04, px: 512, tiltMaxDeg: 40 };

/** The display now in the room, if there is one (its group; shown when group.visible). js/xr.js docks the small vitals strip under it while it is up. */
export const LX_SCREEN = { group: null, bottomM: 0 };
/** Builds the screen's objects and its render target. Nothing is drawn by this module: it holds the target the picture is drawn into. */
export function createLxScreen({ world }) {
  const W = PLACE.widthM, B = PLACE.bezelM, LB = PLACE.labelM, H = W + LB;
  const rt = new THREE.WebGLRenderTarget(PLACE.px, PLACE.px, { depthBuffer: true, stencilBuffer: true, type: THREE.HalfFloatType });      /* half float: the picture is in the scene's own linear light and is tone-mapped when the panel is drawn, as the flat page's window is */
  rt.texture.name = 'lx_screen_picture';
  const group = new THREE.Group(); group.name = 'xr_lx_screen'; group.visible = false; group.userData.noOcclude = true;
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * B, H + 2 * B, 0.012), new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.6, metalness: 0.2 })); bezel.position.set(0, -LB / 2, -0.007); bezel.name = 'lx_screen_bezel';
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(W, W), new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: true })); pic.name = 'lx_screen_picture';
  // the label strip under the picture, on the bezel
  const cv = document.createElement('canvas'); cv.width = 1536; cv.height = Math.round(1536 * LB / W); const g = cv.getContext('2d'); g.fillStyle = '#15181c'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#e8eef2'; g.font = `bold ${Math.round(cv.height * 0.46)}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText('TEACHING DISPLAY', cv.width / 2, cv.height * 0.27);
  g.fillStyle = '#b4c0c8'; g.font = `${Math.round(cv.height * 0.28)}px system-ui, sans-serif`; g.fillText('a drawing: a direct laryngoscope has no screen', cv.width / 2, cv.height * 0.72);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(W, LB), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); label.position.set(0, -(W + LB) / 2, 0.0005); label.name = 'lx_screen_label';
  group.add(bezel, pic, label); world.scene.add(group); LX_SCREEN.group = group; LX_SCREEN.bottomM = W / 2 + LB + B;      /* how far below the picture's middle the bezel ends */
  const eyeAt = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion();
  return { group, rt, picMesh: pic, width: W,
    /** Put the screen: over the chest, facing the operator's head (head world position `eye`), tilted at most tiltMaxDeg from upright. */
    place(chestW, feetDirW, eye) {
      const c = chestW.clone().addScaledVector(feetDirW, PLACE.towardFeetM); c.y += PLACE.chestUpM; group.position.copy(c);
      eyeAt.copy(eye); m4.lookAt(eyeAt, c, up); qq.setFromRotationMatrix(m4); group.quaternion.copy(qq);      /* Matrix4.lookAt(eye, target) makes +Z point from the target to the eye: the plane's front is +Z, so this faces it at the head */
      const e = new THREE.Euler().setFromQuaternion(group.quaternion, 'YXZ'), lim = PLACE.tiltMaxDeg * Math.PI / 180; e.x = Math.max(-lim, Math.min(lim, e.x)); e.z = 0; group.quaternion.setFromEuler(e); group.updateMatrixWorld(true); } };
}
