// Static equivalent of the old Emscripten binding generator. This keeps
// the embedded page's content security policy free of unsafe-eval.
function craftInvokerFunction(name,types,klass,invoke,fn){
  const method=types[1]!==null && klass!==null;
  const args=types.slice(method?1:2);
  const useStack=args.some(t=>t.destructorFunction===undefined);
  // AudioBuffer.set(index, sample) runs 16,000 times per second. Avoid
  // building rest, mapped and destructor arrays for primitive arguments.
  if(method && args.length===3 && args.every(t=>t.destructorFunction===null)){
    const [receiver,index,sample]=args;
    return function(i,value){
      if(arguments.length!==2) throwBindingError(name+' argument count');
      const result=invoke(fn,receiver.toWireType(null,this),
        index.toWireType(null,i),sample.toWireType(null,value));
      if(types[0].name!=='void') return types[0].fromWireType(result);
    };
  }
  return function(...values){
    if(values.length!==types.length-2) throwBindingError(name+' argument count');
    if(method) values.unshift(this);
    const stack=useStack?[]:null;
    const wire=args.map((type,i)=>type.toWireType(stack,values[i]));
    const result=invoke(fn,...wire);
    if(stack) runDestructors(stack);
    else args.forEach((type,i)=>type.destructorFunction?.(wire[i]));
    if(types[0].name!=='void') return types[0].fromWireType(result);
  };
}
