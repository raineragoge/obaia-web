import {sweepPhotos} from './retention.mjs';

export default {
 async scheduled(_event, env) {
  const removed = await sweepPhotos(env.OBAIA_DB);
  console.log(`OBAIA · fotos sin uso retiradas: ${removed}`);
 }
};
