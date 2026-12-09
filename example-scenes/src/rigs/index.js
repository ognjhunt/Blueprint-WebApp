/**
 * Robot rigs. createArm({ model: 'ur5e'|'ur10e', tool: '2f85'|'suction'|'none', assets }) returns
 * { root, joints, tcp, setJoints(q), solveIK(p, quat, seed, {rest}), setGrip/gripFor/setGripWidth | setVacuum }.
 * Choreography helpers turn key poses into cyclic joint tracks and carry items. See arm.js and choreography.js.
 * The humanoid rigs live in src/humanoid (separate owner).
 */
export { createArm, MODELS, armMaterials, wristCamera } from './arm.js';
export { solveIK, downPose, poseError } from './ik.js';
export { suctionTool } from './suction.js';
export { cableRun } from './cables.js';
export { solvePoses, sequence, gripSchedule, attach, carried, settle } from './choreography.js';
