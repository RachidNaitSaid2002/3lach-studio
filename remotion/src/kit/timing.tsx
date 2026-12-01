// Times in bespoke scenes come from words.json: useWord("l1w13") = when word 13 of line 1 is spoken, in seconds
// LOCAL to the scene. Unknown ids throw -> the check fails. Ids are listed per segment in brief.json.
import { useContext } from "react";
import { BespokeCtx } from "./text";

export const useWord = () => {
  const d = useContext(BespokeCtx);
  return (id: string): number => {
    if (!(id in d.words)) throw new Error(`useWord(): unknown word id "${id}"`);
    return d.words[id] - d.sceneStart;
  };
};
