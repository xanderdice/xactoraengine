// Use exactly the two linked stylesheets of the editor in isolated DOM audits.
export async function editorStyles(){
    return (await Promise.all(['toolbar.css','style.css'].map(async file=>{const response=await fetch('/editor/public/'+file);if(!response.ok)throw Error('Editor stylesheet unavailable: '+file);return response.text();}))).join('\n');
}
