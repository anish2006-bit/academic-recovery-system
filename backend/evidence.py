"""Shared course language and optional offline embeddings."""
import re
from . import semantic
from .quality import COMMON

STOP = COMMON | set("""
a an what who how why define explain describe evaluate illustrate problem solution calculate
show find prove derive determine assume suppose consider answer following marks mark question
questions paper exam exams examination assignment assignments notes lecture lectures syllabus
pyq pyqs problems examples mid end semester course previous year date time limit max total
full page department institute technology university class section subject quiz compulsory
may january february march april june july august september october november december
also all both each any every either other same first second third final initial next below above
hint state whether possible write expression obtain compute only two one three four number
part result results such equal equals different using between about made make given which would
could should must from into then there whose their your they them these those than this where
compare comparison relate related across relevant similar similarities difference differences
repeat repeated concept concepts topic topics does has been there when over under its with without
and not are for but can how was were therefore now will use how what available text what
please help teach learn study detailed important solve worked practice asked describe discuss
""".split()) - {"state","time"}
TERM=re.compile(r"[^\W\d_]{3,}(?:[-'][^\W\d_]+)*",re.UNICODE)


def stem(w:str)->str:
    w=w.casefold().replace("’","'").removesuffix("'s")
    if len(w)>4 and w.endswith("ies"):return w[:-3]+"y"
    if len(w)>4 and w.endswith("s") and not w.endswith(("ss","is","us")):return w[:-1]
    return w


def terms(text:str)->set[str]:
    return {stem(w) for w in TERM.findall(text.lower()) if w not in STOP and stem(w) not in STOP}


def encoder():
    if not semantic.model_path():return None
    try:
        return semantic.configured(True,False).vector
    except RuntimeError:
        return None


def similarity(a:str,b:str,vector)->float:
    if vector is None:return 0.
    return max(0.,min(1.,sum(x*y for x,y in zip(vector(a[:900]),vector(b[:900]),strict=True))))


def best_topic(text:str,names:list[str],vector=None)->tuple[str|None,float]:
    keys=terms(text)
    scores=[]
    for name in names:
        target=terms(name)
        if not target:continue
        common=keys & target
        literal=name.casefold() in text.casefold() and bool(common)
        if not common and vector is None:continue
        dense=similarity(name,text,vector)
        score=.5*len(common)/len(target)+.3*dense+.15*literal+.05*min(2,len(common))
        if not common:
            if dense<.72:continue
            score=.8*dense
        if len(target)==1 and len(name)<5 and not literal:continue
        scores.append((score,name))
    if not scores:return None,0.
    scores.sort(reverse=True)
    first,name=scores[0]
    if first<.53 or (len(scores)>1 and first-scores[1][0]<.025 and first<.77):
        return None,0.
    return name,round(min(first,1.),3)
