// Static equivalent of the old Emscripten binding generator. This keeps
// the embedded page's content security policy free of unsafe-eval.
function craftInvokerFunction(name,types,klass,invoke,fn){
  const method=types[1]!==null && klass!==null;
  const args=types.slice(method?1:2);
  const useStack=args.some(t=>t.destructorFunction===undefined);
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
