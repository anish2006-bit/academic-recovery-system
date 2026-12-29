"""Authenticated, deterministic course analysis and planning."""
from typing import Literal
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from . import cross, discovery, evidence, graph, optimization, pyq, quality, recovery, routes, semantic
from .rag import course_scoped_documents
from .routes import Course, DB, root
from .planner import Name

router=APIRouter(prefix="/api"+root,tags=["Course analysis"])


class Review(BaseModel):
    student:Name
    limit:int=Field(16,ge=1,le=40)
    save_topics:bool=False
    accept:list[tuple[Name,Name]]=Field(default_factory=list,max_length=100)


class PageCheck(quality.Quality):
    document_id:int
    page:int


class Report(BaseModel):
    checks:list[PageCheck]
    concepts:list[discovery.Concept]
    graph:graph.Graph
    suggestions:list[discovery.Suggestion]
    history:pyq.History
    connections:list[cross.Match]
    targets:list[optimization.Target]
    mastery_known:list[str]
    method:str


@router.post("/reanalyse")
def analyse(c:Course,s:DB,body:Review)->Report:
    docs=routes.resources(s,c)
    checks=[PageCheck(document_id=d.id,page=i,**quality.assess(text).model_dump())
            for d in docs for i,text in enumerate(d.pages,1)]
    docs=course_scoped_documents(docs)
    pages=discovery.pages(docs)
    existing=routes.get_graph(c,s,None,None)
    vector=evidence.encoder()
    concepts=discovery.discover(pages,[],body.limit,vector)
    nodes=existing.nodes.copy()
    for topic in concepts:
        if len(nodes)>=40:break
        same=next((n for n in nodes if n.name.casefold()==topic.name.casefold() or
            (evidence.terms(topic.name) and evidence.terms(n.name)==evidence.terms(topic.name))),None)
        if same:topic.name=same.name
        else:nodes.append(graph.Node(name=topic.name))
    suggestions=discovery.propose(nodes,pages)
    accepted=set(body.accept)
    proposed={(e.parent,e.child):e for e in suggestions}
    if accepted-proposed.keys():
        raise HTTPException(422,"Review the current evidence before accepting an edge.")
    for node in nodes:
        node.requires.extend(sorted(a for a,b in accepted if b==node.name))
    known={m.topic_id:m.knowledge for m in routes.scores(s,c,body.student)}
    mastery={t.name:known[t.id] for t in routes.topics(s,c) if t.id in known}
    result=graph.analyze(nodes,{n for n,v in mastery.items() if v>=.8})
    result.reasons=existing.reasons
    for a,b in accepted:result.reasons.setdefault(b,{})[a]=proposed[a,b].explanation
    if body.save_topics and nodes:
        routes.update_graph(c,s,nodes)
        ids={t.name:t.id for t in routes.topics(s,c)}
        from .db import Reason
        for a,b in accepted:
            s.add(Reason(topic_id=ids[b],parent_id=ids[a],note=proposed[a,b].explanation))
    history=pyq.analyze([d for d in docs if d.kind=="exam"],[n.name for n in nodes])
    importance={t.name:t.score for t in concepts}
    targets=[optimization.Target(
        name=node.name,requires=node.requires,minutes=30,mastery=mastery.get(node.name,0),
        weight=min(100,round(1+importance.get(node.name,0)/10+history.frequency.get(node.name,0)+history.known_marks.get(node.name,0)/10,2))
        ) for node in nodes]
    return Report(checks=checks,concepts=concepts,graph=result,suggestions=suggestions,history=history,
        connections=cross.links(docs,history,pages,vector),targets=targets,mastery_known=sorted(mastery),
        method="MiniLM + TF-IDF" if vector else "TF-IDF")


class Plan(Review):
    available_minutes:int=Field(ge=15,le=1440)
    revision_minutes:int=Field(default=0,ge=0,le=1440)
    break_minutes:int=Field(default=0,ge=0,le=120)
    algorithm:Literal["equal","priority","marginal","dp"]="marginal"


@router.post("/auto-plan")
def auto_plan(c:Course,s:DB,body:Plan)->recovery.Change:
    report=analyse(c,s,body)
    if not report.targets:
        raise HTTPException(422,"Insufficient readable material for a plan. Review page quality or supply a syllabus.")
    return routes.optimize(c,s,recovery.Create(
        student=body.student,topics=report.targets,available_minutes=body.available_minutes,
        break_minutes=body.break_minutes,revision_minutes=body.revision_minutes,algorithm=body.algorithm))


@router.post("/compare-sources")
def compare_sources(c:Course,s:DB,query:semantic.Query)->cross.Comparison:
    try:
        engine=semantic.configured(query.mode!="bm25",query.rerank)
        return cross.compare(engine,routes.resources(s,c),query)
    except RuntimeError as exc:
        raise HTTPException(503,"Local model unavailable") from exc
