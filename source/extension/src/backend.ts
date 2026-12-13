import { createExtension } from './helper-backend';
import { createNativeClient } from './native-client';
declare const spindle: import('lumiverse-spindle-types').SpindleAPI;
// Lumiverse owns runner teardown when this backend unloads.
createExtension(spindle,createNativeClient(spindle));
