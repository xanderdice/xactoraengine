// Keep the best bounded set with the worst entry at the root.
// compare(a,b) is negative when a has higher priority. Ties stay deterministic.
export function offerSelection(heap,value,limit,compare){
    let index=heap.length;
    if(index<limit){
        heap.push(value);
        while(index){
            const parent=(index-1)>>1;
            if(compare(heap[parent],value)>=0)break;
            heap[index]=heap[parent];index=parent;
        }
        heap[index]=value;
        return;
    }
    if(compare(value,heap[0])>=0)return;
    index=0;
    while(index*2+1<heap.length){
        let child=index*2+1;
        if(child+1<heap.length&&compare(heap[child+1],heap[child])>0)child++;
        if(compare(value,heap[child])>=0)break;
        heap[index]=heap[child];index=child;
    }
    heap[index]=value;
}
