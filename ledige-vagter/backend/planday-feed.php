<?php
/**
 * JIC Planday seven-day schedule feed (assigned + unassigned shifts).
 * DEPLOY ONLY on a PHP-capable private server (e.g. Simply.com), not GitHub Pages.
 * Credentials are read from server environment, NEVER from this repository.
 * Read README.md before enabling: confirm actual shift status field with live API.
 */
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Access-Control-Allow-Origin: https://kontor.jic.dk');
header('Vary: Origin');
function output(int $code, array $data): never {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function requestJson(string $url, array $headers = [], ?string $post = null): array {
    $ch=curl_init($url);
    curl_setopt_array($ch, [
      CURLOPT_RETURNTRANSFER=>true, CURLOPT_CONNECTTIMEOUT=>8, CURLOPT_TIMEOUT=>25,
      CURLOPT_HTTPHEADER=>$headers, CURLOPT_FOLLOWLOCATION=>false,
      CURLOPT_SSL_VERIFYPEER=>true
    ]);
    if($post!==null) {
      curl_setopt($ch,CURLOPT_POST,true);
      curl_setopt($ch,CURLOPT_POSTFIELDS,$post);
    }
    $raw=curl_exec($ch);
    $status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);
    $error=curl_error($ch);
    curl_close($ch);
    if($raw===false || $status<200 || $status>=300)throw new RuntimeException("External API error ".$status." ".$error);
    $data=json_decode($raw,true);
    if(!is_array($data))throw new RuntimeException("Unexpected API response");
    return $data;
}
$id=getenv('PLANDAY_CLIENT_ID');
$refresh=getenv('PLANDAY_REFRESH_TOKEN');
if(!$id || !$refresh)output(503,['error'=>'Serveren mangler API-konfiguration']);
try{
    $auth=requestJson('https://id.planday.com/connect/token',
       ['Content-Type: application/x-www-form-urlencoded'],
       http_build_query(['client_id'=>$id,'grant_type'=>'refresh_token','refresh_token'=>$refresh]));
    if(empty($auth['access_token']))throw new RuntimeException('No access token');
    $headers=['X-ClientId: '.$id,'Authorization: Bearer '.$auth['access_token'],'Accept: application/json'];
    $start=(new DateTimeImmutable('today',new DateTimeZone('Europe/Copenhagen')))->format('Y-m-d');
    $end=(new DateTimeImmutable('today',new DateTimeZone('Europe/Copenhagen')))->modify('+7 days')->format('Y-m-d');
    $records=[];
    // Schedule v1 shifts. Validate the response shape/status with a controlled live test.
    for($offset=0;$offset<1500;$offset+=100){
      $url='https://openapi.planday.com/schedule/v1/Shifts?'.http_build_query([
          'from'=>$start,'to'=>$end,'limit'=>100,'offset'=>$offset
      ]);
      $result=requestJson($url,$headers);
      $page=$result['data']??$result['shifts']??null;
      if(!is_array($page) || !array_is_list($page))throw new RuntimeException('Unrecognized shift payload; check API schema');
      $records=array_merge($records,$page);
      if(count($page)<100)break;
    }
    $departments=[];
    try {
      $r=requestJson('https://openapi.planday.com/hr/v1/Departments',$headers);
      foreach(($r['data']??[]) as $d){
        if(isset($d['id'],$d['name']))$departments[(string)$d['id']]=(string)$d['name'];
      }
    } catch(Throwable $ignored){}
    $items=[];
    foreach($records as $s){
      if(!is_array($s))continue;
      $rawStatus=strtolower(preg_replace('/[^a-z]/i','',(string)($s['status']??$s['shiftStatus']??'')));
      // Ignore cancelled / deleted / unrecognized shifts.
      if(in_array($rawStatus,['cancelled','canceled','deleted','draft','rejected'],true))continue;
      $employeeId=$s['employeeId']??($s['employee']['id']??null);
      $assigned= $employeeId!==null && $employeeId!=='' && $employeeId!==0 && $employeeId!=='0';
      $isOpen=in_array($rawStatus,['open','openshift','available'],true);
      $isFilled=in_array($rawStatus,['assigned','approved','confirmed','filled','published','accepted'],true);
      // Conservative mapping: never infer a vacant shift from missing employeeId alone.
      // Adjust after validating real status values in the tenant's API response.
      if($assigned && !$isOpen)$state='filled';
      elseif(!$assigned && $isOpen)$state='open';
      elseif(!$assigned && $isFilled)continue;
      else continue;
      $begin=$s['startDateTime']??$s['start']??null;
      $finish=$s['endDateTime']??$s['end']??null;
      if(!$begin || !$finish || !strtotime((string)$begin) || !strtotime((string)$finish))continue;
      $day=(new DateTimeImmutable((string)$begin))->setTimezone(new DateTimeZone('Europe/Copenhagen'))->format('Y-m-d');
      if($day < $start || $day >= $end)continue;
      $department=$departments[(string)($s['departmentId']??'')]??'Jetsmark Idrætscenter';
      $items[]=[
        'start'=>date(DATE_ATOM,strtotime((string)$begin)),
        'end'=>date(DATE_ATOM,strtotime((string)$finish)),
        'department'=>$department,
        'role'=>substr((string)($s['positionName']??$s['shiftTypeName']??'Vagt'),0,90),
        'status'=>$state
      ];
    }
    usort($items,fn($a,$b)=>strcmp($a['start'],$b['start']));
    output(200,['updatedAt'=>date(DATE_ATOM),'shifts'=>$items]);
}catch(Throwable $e){
    error_log('[JIC Planday] '.$e->getMessage());
    output(502,['error'=>'Planday-data kan ikke hentes. Kontrollér serverlog og API-konfiguration.']);
}
