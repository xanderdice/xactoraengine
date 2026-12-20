// Serialize asynchronous demo operations and restore previous control availability.
export class AuditLock {
    busy=false;
    async run(controls, action) {
        if(this.busy)return false;
        this.busy=true;
        const disabled=controls.map(c=>c.disabled);
        controls.forEach(c=>c.disabled=true);
        try{await action();return true;}
        finally{controls.forEach((c,i)=>c.disabled=disabled[i]);this.busy=false;}
    }
}
