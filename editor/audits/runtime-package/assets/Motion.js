import {Script} from "../../../../src/core/scripts.js";
export default class Motion extends Script { onUpdate(){this.actant.transform.moveAt(1,0,0);} }
