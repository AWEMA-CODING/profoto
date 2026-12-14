export function safeCrop<E extends object>(photo:{width:number;height:number;faces?:number[][];edits:E},target:number):E & {fit:'contain'|'cover';zoom:number;x:number;y:number};
export function pageRatio(book:{format:string;orientation:string;theme?:string},layout:string,index:number):number;
