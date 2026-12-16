<?php
/**
 * JIC: status-only scope test for newly approved Planday Absence and Punchclock.
 * Deploy to /api/jic-planday-adgangstest.php on Simply.com.
 * Never returns names, entries, tokens, or request details.
 * Remove from server after the test is completed.
 */
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function respond(int $code,array $payload): never {
    http_response_code($code);
    echo json_encode($payload,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
    exit;
}
$configFile=dirname(__DIR__).'/planday-private/config.php';
$config=is_file($configFile)?require $configFile:null;
if(!is_array($config) || empty($config['client_id']) || empty($config['refresh_token'])){
    respond(503,['error'=>'Serverkonfiguration mangler']);
}
$allowed=$config['allowed_ips']??[];
if(!is_array($allowed)||!in_array($_SERVER['REMOTE_ADDR']??'',$allowed,true)){
    respond(403,['error'=>'Kun intern adgang']);
}
function requestStatus(string $url,array $headers,?string $post=null): array {
    $ch=curl_init($url);
    curl_setopt_array($ch,[
        CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>8,CURLOPT_TIMEOUT=>25,
        CURLOPT_HTTPHEADER=>$headers,CURLOPT_FOLLOWLOCATION=>false,
        CURLOPT_SSL_VERIFYPEER=>true
    ]);
    if($post!==null){curl_setopt($ch,CURLOPT_POST,true);curl_setopt($ch,CURLOPT_POSTFIELDS,$post);}
    $body=curl_exec($ch);
    $code=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);
    if($body===false)return ['http'=>0,'error'=>'network'];
    return ['http'=>$code,'body'=>$body];
}
try {
    $id=(string)$config['client_id'];
    $res=requestStatus('https://id.planday.com/connect/token',
       ['Content-Type: application/x-www-form-urlencoded'],
       http_build_query(['client_id'=>$id,'grant_type'=>'refresh_token','refresh_token'=>$config['refresh_token']]));
    if($res['http']!==200)respond(502,['token'=>'Fejl','token_http'=>$res['http']]);
    $token=json_decode($res['body'],true)['access_token']??null;
    if(!$token)respond(502,['token'=>'Kunne ikke hente adgangstoken']);
    $headers=['X-ClientId: '.$id,'Authorization: Bearer '.$token,'Accept: application/json'];
    $today=(new DateTimeImmutable('today',new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d');
    $end=(new DateTimeImmutable('today',new DateTimeZone('Europe/Copenhagen')))->modify('+7 days')->format('Y-m-d');
    $checks=[
       'ferie_ansogninger'=>'https://openapi.planday.com/absence/v1.0/absencerequests?'.http_build_query(['startDate'=>$today,'endDate'=>$end,'limit'=>1]),
       'ferie_registreringer'=>'https://openapi.planday.com/absence/v1.0/absencerecords?'.http_build_query(['startDate'=>$today,'endDate'=>$end,'statuses'=>['Approved']]),
       'fravaerstyper'=>'https://openapi.planday.com/absence/v1.0/accounttypes',
       'stempelur'=>'https://openapi.planday.com/punchclock/v1.0/punchclockshifts?'.http_build_query(['from'=>$today,'to'=>$end,'limit'=>1])
    ];
    $out=['token'=>'OK','periode'=>$today.' til '.$end,'checks'=>[]];
    foreach($checks as $name=>$url){
       $test=requestStatus($url,$headers);
       $out['checks'][$name]=[
          'http'=>$test['http'],
          'adgang'=>$test['http']===200?'OK':($test['http']===401||$test['http']===403?'Ingen adgang':'Kræver kontrol')
       ];
    }
    respond(200,$out);
} catch(Throwable $e){
    error_log('[JIC Planday scope check] '.$e->getMessage());
    respond(502,['error'=>'API-testen kunne ikke gennemføres']);
}
