import { registerImageCodec } from '../../internal/imageCodec.js';
import { webImageCodec } from './codec.js';

registerImageCodec(webImageCodec);
