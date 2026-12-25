import { MathUtils, Quaternion, Vector3 } from "three";

type Axes = [number, number, number];
type Key<Value> = { at: number; value: Value };

export type NativeRevolution = {
  axis: Axes;
  rotationSpeed: number;
  centerMin: Axes;
  centerMax: Axes;
  radiusIncrement: number;
  variableRadius: boolean;
  radiusRepeatTimes: number;
  radiusScales: Key<number>[];
};

export type NativeRevoluMove = NativeRevolution & {
  variableVelocity: boolean;
  velocityRepeatTimes: number;
  constantVelocity: Axes;
  velocity: Key<Axes>[];
};

function curvePhase(age: number, repeat: number) {
  return repeat === 1 ? age : (age * repeat) % 1;
}

function curveKey(keys: Key<unknown>[], t: number) {
  if (!keys.length) return -1;
  if (t <= keys[0].at) return 0;
  const last = keys.length - 1;
  if (t >= keys[last].at) return last;
  for (let i = 0; i < last; i++) {
    if (keys[i].at <= t && t < keys[i + 1].at) return i;
  }
  return -1;
}

function curveBlend(t: number, before: number, after?: number) {
  return after !== undefined && t > before ? (t - before) / (after - before) : 0;
}

export function createNativeParticleOrbit(source: NativeRevolution | NativeRevoluMove) {
  const axis = new Vector3(...source.axis);
  const rotation = new Quaternion();
  const angularSpeed = MathUtils.degToRad(source.rotationSpeed);
  const center = new Vector3();
  const radial = new Vector3();
  const weightedVelocity = new Vector3();
  const nextVelocity = new Vector3();
  const movement = "constantVelocity" in source ? source : undefined;
  let delta = 0;

  return {
    prepare(step: number, origin?: Vector3) {
      delta = step;
      rotation.setFromAxisAngle(axis, angularSpeed * step);
      const min = source.centerMin;
      const max = source.centerMax;
      center.set(MathUtils.randFloat(min[0], max[0]), MathUtils.randFloat(min[1], max[1]), MathUtils.randFloat(min[2], max[2]));
      if (origin) center.add(origin);
    },
    direction(position: Vector3, velocity: Vector3, age: number) {
      radial.copy(position).sub(center);
      velocity.copy(radial).applyQuaternion(rotation).sub(radial).multiplyScalar(delta);
      let radius = source.radiusIncrement;
      if (source.variableRadius) {
        const t = curvePhase(age, source.radiusRepeatTimes);
        const i = curveKey(source.radiusScales, t);
        const start = source.radiusScales[i];
        const end = source.radiusScales[i + 1];
        radius = start ? MathUtils.lerp(start.value, end?.value ?? start.value, curveBlend(t, start.at, end?.at)) : 0;
      }
      velocity.addScaledVector(radial.normalize(), radius);
      if (!movement) return;
      if (!movement.variableVelocity) {
        velocity.add(weightedVelocity.fromArray(movement.constantVelocity));
        return;
      }
      const t = curvePhase(age, movement.velocityRepeatTimes);
      const i = curveKey(movement.velocity, t);
      const start = movement.velocity[i];
      const end = movement.velocity[i + 1];
      if (!start) return;
      weightedVelocity.fromArray(start.value);
      if (end) weightedVelocity.lerp(nextVelocity.fromArray(end.value), curveBlend(t, start.at, end.at));
      velocity.add(weightedVelocity);
    },
  };
}
