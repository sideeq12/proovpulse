import { createNetlifyHandler } from '../lib/runtime.mjs';

export default createNetlifyHandler();
export const config = { path: '/*', preferStatic: false };
