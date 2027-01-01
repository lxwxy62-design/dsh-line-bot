"""Reconcile one verified delivery record. This worker has no send operation."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

_NAME=re.compile(r'^交付_\d{8}_\d{6}_\d{6}\.json$')
_OPERATION=re.compile(r'^delivery-[0-9a-f]{32}$')
_REVISION=re.compile(r'^[0-9a-f]{64}$')
_UNSENT={'notification-event-filtered','notifications-disabled'}


def _unique(pairs):
    result={}
    for key,value in pairs:
        if key in result:raise ValueError('duplicate-key')
        result[key]=value
    return result


def reconcile(request, *, task_root, client):
    """A verified terminal receipt is the only reason to update a record."""
    try:
        from jiarun_core.core.fs import atomic_write,fingerprint,guard,json_bytes,SourceChanged
    except ImportError:
        from jiarun_core.fs import atomic_write,fingerprint,guard,json_bytes,SourceChanged
    from jiarun_core.paths import delivery_state
    from jiarun_core.交付.微信bot通道 import revision
    try:
        required = ('path', 'sha256', 'bytes', 'mtime_ns', 'operationId', 'sourceRevision')
        if not isinstance(request, dict) or any(k not in request for k in required):
            return 'SKIPPED'
        if not isinstance(request['path'], str) or not isinstance(request['sha256'], str):
            return 'SKIPPED'
        try:
            expected={'sha256':request['sha256'],'bytes':int(request['bytes']),'mtime_ns':int(request['mtime_ns'])}
        except (TypeError, ValueError):
            return 'SKIPPED'
        directory=delivery_state(task_root).absolute()
        path=guard(Path(request['path']),directory)
        if path.parent!=directory or not _NAME.fullmatch(path.name):return 'SKIPPED'
        before=fingerprint(path)
        if before!=expected or before['bytes']>2*1024*1024:return 'STALE'
        value=json.loads(path.read_text(encoding='utf-8'),object_pairs_hook=_unique)
        previous=value.get('wechat_result') if isinstance(value,dict) else None
        operation=request['operationId'];source=request['sourceRevision']
        if not isinstance(previous,dict) or value.get('wechat_notified') is not False or value.get('wechat_skipped') is not False \
                or previous.get('status')!='UNKNOWN' or previous.get('operationId')!=operation or previous.get('sourceRevision')!=source \
                or not isinstance(operation,str) or not _OPERATION.fullmatch(operation) or not isinstance(source,str) or not _REVISION.fullmatch(source):
            return 'SKIPPED'
        text=value.get('wechat_text')
        if not isinstance(text,str) or not text.strip() or len(text)>500 or len(text.encode('utf-8'))>2000 or revision(text)!=source:
            return 'SKIPPED'
        if not isinstance(value.get('items'),list):return 'SKIPPED'
        prior=value.get('wechat_status_query')
        if isinstance(prior,dict) and prior.get('operationId')==operation and prior.get('sourceRevision')==source \
                and prior.get('status')=='NOT_READY' and prior.get('reason') in _UNSENT \
                and prior.get('confirmed') is False and prior.get('dispatched') is False:
            return 'UNCHANGED'
        # The only external interaction is a read of this operation's receipt.
        result=client.call('status',{'operationId':operation,'sourceRevision':source,'receiptReadback':True},timeout=5.0)
        if not isinstance(result,dict) or result.get('operationId')!=operation or result.get('sourceRevision')!=source:
            return 'UNCONFIRMED'
        sent=result.get('status')=='SENT' and result.get('confirmed') is True and result.get('dispatched') is True \
            and isinstance(result.get('deliveryId'),str) and re.fullmatch(r'n-[a-f0-9]{64}',result['deliveryId']) is not None
        unsent=result.get('status')=='NOT_READY' and result.get('reason') in _UNSENT \
            and result.get('confirmed') is False and result.get('dispatched') is False
        if not sent and not unsent:return 'UNCONFIRMED'
        # Keep the same record semantics as the existing readback operation.
        value['wechat_status_query']=result
        if sent:value.update(wechat_notified=True,wechat_result=result)
        atomic_write(path,json_bytes(value),before,directory)
        return 'UPDATED_SENT' if sent else 'UPDATED_UNSENT'
    except SourceChanged:return 'STALE'
    except (OSError,ValueError,TypeError,KeyError,UnicodeError):return 'UNAVAILABLE'


def main():
    from jiarun_core.paths import fixture_mode,task_root
    from jiarun_core.交付.微信bot通道 import WindowsBusinessClient
    root=task_root()
    if fixture_mode(root):return 'SKIPPED'
    raw=sys.stdin.buffer.read(16385)
    if len(raw)>16384:return 'SKIPPED'
    request=json.loads(raw.decode('utf-8'),object_pairs_hook=_unique)
    if not isinstance(request,dict):return 'SKIPPED'
    return reconcile(request,task_root=root,client=WindowsBusinessClient())


if __name__=='__main__':
    try:status=main()
    except Exception:status='UNAVAILABLE'
    print(json.dumps({'status':status},ensure_ascii=True))
