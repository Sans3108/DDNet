import { registerImageCodec } from '../../internal/imageCodec.js';
import { nodeImageCodec } from './codec.js';

registerImageCodec(nodeImageCodec);
