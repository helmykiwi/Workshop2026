import {invoke,invalidate} from "./backend";
export async function deleteAccount(uid){await invoke("delete",{uid});for(const k of ["users","listings","groupBuys"])invalidate(k)}
