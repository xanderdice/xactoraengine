// Independent lossless RGBA8 fixtures: PNG filter 0, no color/profile chunks.
// IDAT was encoded offline from the pixel formula below, not browser Canvas.
const pngs=[
    'iVBORw0KGgoAAAANSUhEUgAAAAcAAAAFCAYAAACJmvbYAAAAnElEQVR4nAGRAG7/AAAAAP8lE0P/SiaG/285yf+UTAz/uV9P/95ykv8AA4XV/yiYGP9Nq1v/cr6e/5fR4f+85CT/4fdn/wAGCqr/Kx3t/1AwMP91Q3P/mla2/79p+f/kfDz/AAmPf/8uosL/U7UF/3jISP+d24v/wu7O/+cBEf8ADBRU/zEnl/9WOtr/e00d/6BgYP/Fc6P/6obm/38PUr/R/lSyAAAAAElFTkSuQmCC',
    'iVBORw0KGgoAAAANSUhEUgAAAAcAAAAFCAYAAACJmvbYAAAAdklEQVR4nA3NxQGDABBFQYqNuxvEpQ7iTohrKb+Xlz3PYRw/IqZRMYuJeVwsEmKZFKuUcNZpscmIbVbscmKfF4eCOBYNg5I4lUVYEeequNTEtS5uDcN7Uzxa4umKlyfebfHpiG/X8NcTft/egb1De0f2ju2diD80vGh2dfD/twAAAABJRU5ErkJggg==',
];
export function nativeMipFixture(normal=false){
    const width=7,height=5,pixels=new Uint8Array(width*height*4);
    for(let i=0;i<width*height;i++)pixels.set(normal?[160+i%29,100+i%37,220,255]:[i*37%256,i*19%256,i*67%256,255],i*4);
    return {width,height,pixels,bytes:Uint8Array.from(atob(pngs[Number(!!normal)]),c=>c.charCodeAt(0))};
}
