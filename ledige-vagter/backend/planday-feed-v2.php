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
    if($raw===false || $status<200 || $status>=300)throw new RuntimeException("External API error ".$status." ".$error);
    $data=json_decode($raw,true);
    if(!is_array($data))throw new RuntimeException("Unexpected API response");
    return $data;
}
$configFile=dirname(__DIR__).'/planday-private/config.php';
$config=is_file($configFile)?require $configFile:null;
$id=is_array($config)?($config['client_id']??null):null;
$refresh=is_array($config)?($config['refresh_token']??null):null;
if(!$id || !$refresh)output(503,['error'=>'Serveren mangler API-konfiguration']);
$allowed=$config['allowed_ips']??[];
if(!is_array($allowed) || !$allowed || !in_array($_SERVER['REMOTE_ADDR']??'', $allowed,true)){
    output(403,['error'=>'Kun intern adgang']);
}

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
    for($offset=0;$offset<1500;$offset+=50){
      $url='https://openapi.planday.com/scheduling/v1.0/shifts?'.http_build_query([
          'from'=>$start,'to'=>$end,'limit'=>50,'offset'=>$offset
      ]);
      $result=requestJson($url,$headers);
      $page=$result['data']??$result['shifts']??null;
      if(!is_array($page) || !array_is_list($page))throw new RuntimeException('Unrecognized shift payload; check API schema');
      $records=array_merge($records,$page);
      if(count($page)<50)break;
    }
    $departments=[];
    try {
      $r=requestJson('https://openapi.planday.com/hr/v1.0/departments',$headers);
      foreach(($r['data']??[]) as $d){
        if(isset($d['id'],$d['name']))$departments[(string)$d['id']]=(string)$d['name'];
      }
    } catch(Throwable $ignored){}
    // Resolve the actual Planday shift TYPE separately from job position.
    // Custom shift types are used for sick leave, holidays, vacation, time off, etc.
    $shiftTypeNames=[];
    try {
      $r=requestJson('https://openapi.planday.com/scheduling/v1.0/shifttypes?limit=500',$headers);
      foreach(($r['data']??$r['shiftTypes']??[]) as $t){
        if(is_array($t)&&isset($t['id'],$t['name']))$shiftTypeNames[(string)$t['id']]=(string)$t['name'];
      }
    }catch(Throwable $e){error_log('[JIC Planday shift types] '.$e->getMessage());}
    $employeeCache=[];$groupCache=[];
    try {
      $r=requestJson('https://openapi.planday.com/hr/v1.0/employeegroups?limit=100',$headers);
      foreach(($r['data']??[]) as $g)if(isset($g['id'],$g['name']))$groupCache[(string)$g['id']]=(string)$g['name'];
    } catch(Throwable $ignored){}
    $items=[];$categoriesByEmployee=[];$itemsByShiftId=[];
    foreach($records as $s){
      if(!is_array($s))continue;
      $rawStatus=strtolower(preg_replace('/[^a-z]/i','',(string)($s['status']??$s['shiftStatus']??'')));
      // Ignore cancelled / deleted / unrecognized shifts.
      if(in_array($rawStatus,['cancelled','canceled','deleted','draft','rejected'],true))continue;
      $employeeId=$s['employeeId']??($s['employee']['id']??null);
      $assigned= $employeeId!==null && $employeeId!=='' && $employeeId!==0 && $employeeId!=='0';
      $isOpen=in_array($rawStatus,['open','openshift','available'],true);
      // Keep every scheduled, assigned shift for the entire calendar day.
      // Planday changes status as Punch Clock entries finish or are approved;
      // those changes must NEVER make an existing employee shift disappear.
      // Cancelled/deleted/draft/rejected shifts were excluded above.
      if($assigned && !$isOpen)$state='filled';
      elseif(!$assigned && $isOpen)$state='open';
      else continue; // Do not guess an open shift from a missing employee ID.
      $begin=$s['startDateTime']??$s['start']??null;
      $finish=$s['endDateTime']??$s['end']??null;
      if(!$begin || !$finish || !strtotime((string)$begin) || !strtotime((string)$finish))continue;
      $day=(new DateTimeImmutable((string)$begin))->setTimezone(new DateTimeZone('Europe/Copenhagen'))->format('Y-m-d');
      if($day < $start || $day >= $end)continue;
      $department=$departments[(string)($s['departmentId']??'')]??'Jetsmark Idrætscenter';
      $groupName=$groupCache[(string)($s['employeeGroupId']??'')]??(string)($s['employeeGroupName']??'');
      $roleName=(string)($s['positionName']??$groupName??'Vagt');
      $shiftTypeId=(string)($s['shiftTypeId']??($s['shiftType']['id']??''));
      $shiftTypeName=trim((string)($shiftTypeNames[$shiftTypeId]??($s['shiftTypeName']??($s['shiftType']['name']??''))));
      $typeText=mb_strtolower($shiftTypeName,'UTF-8');
      $leaveType='';
      if(preg_match('/syg|sick|illness|sygemeld/u',$typeText))$leaveType='sickness';
      elseif(preg_match('/afspads|fleks|flex|time.?off|toil/u',$typeText))$leaveType='timeoff';
      elseif(preg_match('/ferie|vacation|annual.?leave/u',$typeText))$leaveType='vacation';
      elseif(preg_match('/helligdag|helligdags|fridag|fri\s*(?:på|i|ved)?\s*hellig|public.?holiday|bank.?holiday|day.?off|^fri$/u',$typeText))$leaveType='holiday';
      $classification=mb_strtolower($groupName.' '.$roleName,'UTF-8');
      if(preg_match('/caf[eé]/u',$classification))$category='Café';
      elseif(preg_match('/livredder|livredning/u',$classification))$category='Livredder';
      elseif(preg_match('/halassistent|halmedarbejder|haldrift/u',$classification))$category='Halassistent';
      elseif(preg_match('/kontor|administration|bogholder/u',$classification))$category='Kontor';
      elseif(preg_match('/rengøring|rengoering|cleaning/u',$classification))$category='Rengøring';
      else $category='Øvrige';
      $over18=null;
      if($category==='Café'){
         if(preg_match('/under\\s*18|u18/u',$classification))$over18=false;
         elseif(preg_match('/\\+18|over\\s*18|18\\+/u',$classification))$over18=true;
      }
      $name='';
      if($state==='filled' && $assigned){
        $key=(string)$employeeId;
        if(!array_key_exists($key,$employeeCache)){
          try {
            $r=requestJson('https://openapi.planday.com/hr/v1.0/employees/'.rawurlencode($key),$headers);
            $e=$r['data']??$r;
            $employeeCache[$key]=trim((string)($e['name']??trim((string)($e['firstName']??'').' '.(string)($e['lastName']??''))));
          } catch(Throwable $ignored){$employeeCache[$key]='';}
        }
        $name=$employeeCache[$key];
      }
      if($assigned && $category!=='Øvrige')$categoriesByEmployee[(string)$employeeId]=$category;
      $entry=[
        'start'=>date(DATE_ATOM,strtotime((string)$begin)),
        'end'=>date(DATE_ATOM,strtotime((string)$finish)),
        'department'=>$department,
        'role'=>substr($roleName,0,90),
        'category'=>$category,
        'employeeName'=>substr($name,0,120),
        'status'=>$state
      ];
      if($leaveType!=='')$entry['leaveType']=$leaveType;
      if($over18!==null)$entry['over18']=$over18;
      $items[]=$entry;
      if(isset($s['id']))$itemsByShiftId[(string)$s['id']]=count($items)-1;
    }

    // Approved leave only; never export sickness or free-text notes.
    // These are independently optional: if an endpoint is unavailable shifts still work.
    $absences=[];$absenceSeen=[];
    try{
       $accountTypes=requestJson('https://openapi.planday.com/absence/v1.0/accounttypes',$headers);
       $accounts=requestJson('https://openapi.planday.com/absence/v1.0/accounts?limit=500',$headers);
       $typeById=[];$typeNameById=[];
       foreach(($accountTypes['data']??[]) as $type){
          if(!is_array($type)||!isset($type['id']))continue;
          $typeById[(string)$type['id']]=(string)($type['absenceType']??'');
          $typeNameById[(string)$type['id']]=(string)($type['name']??'');
       }
       $accountClasses=[];$accountNames=[];
       foreach(($accounts['data']??[]) as $account){
          if(!is_array($account)||!isset($account['id']))continue;
          $idKey=(string)$account['id'];$t=(string)($account['typeId']??'');
          $accountClasses[$idKey]=$typeById[$t]??'';
          $accountNames[$idKey]=(string)($account['name']??($typeNameById[$t]??''));
       }
       // Keep both approved absence records and approved requests, dedup by employee/day/type.
       $leaveSources=[];
       $leaveSources[]=(requestJson('https://openapi.planday.com/absence/v1.0/absencerecords?'.http_build_query(['startDate'=>$start,'endDate'=>$end,'statuses'=>['Approved']]),$headers))['data']??[];
       for($offset=0;$offset<1500;$offset+=50){
          $requestResult=requestJson('https://openapi.planday.com/absence/v1.0/absencerequests?'.http_build_query(['startDate'=>$start,'endDate'=>$end,'status'=>['Approved'],'limit'=>50,'offset'=>$offset]),$headers);
          $page=$requestResult['data']??[];
          if(!is_array($page))break;
          $leaveSources[]=$page;
          if(count($page)<50)break;
       }
       foreach($leaveSources as $source){
          if(!is_array($source))continue;
          foreach($source as $absence){
             if(!is_array($absence)||strcasecmp((string)($absence['status']??''),'Approved')!==0)continue;
             $employeeKey=(string)($absence['employeeId']??'');
             $period=$absence['absencePeriod']??[];
             $periodStart=substr((string)($period['start']??''),0,10);
             $periodEnd=substr((string)($period['end']??''),0,10);
             if(!$employeeKey||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$periodStart)||!preg_match('/^\d{4}-\d{2}-\d{2}$/',$periodEnd)||$periodEnd<$start||$periodStart>=$end)continue;
             $labels=[];$types=[];
             foreach(($absence['requestedAccounts']??[]) as $a){
                $accountId=(string)($a['id']??'');
                $labels[]=mb_strtolower((string)($a['name']??($accountNames[$accountId]??'')),'UTF-8');
                $types[]=strtolower((string)($accountClasses[$accountId]??''));
             }
             foreach(($absence['registrations']??[]) as $reg){
                $accountId=(string)($reg['account']['id']??'');
                $labels[]=mb_strtolower((string)($accountNames[$accountId]??''),'UTF-8');
                $types[]=strtolower((string)($accountClasses[$accountId]??''));
             }
             $text=implode(' ',$labels);
             $kind='';
             if(in_array('vacation',$types,true) || preg_match('/ferie|vacation|holiday/u',$text))$kind='vacation';
             elseif(in_array('flextime',$types,true) || preg_match('/afspads|flex|time.off.in.lieu|toil/u',$text))$kind='timeoff';
             if(!$kind)continue; // Never show sensitive or unclassified absence.
             if(!isset($employeeCache[$employeeKey])){
                try{
                   $r=requestJson('https://openapi.planday.com/hr/v1.0/employees/'.rawurlencode($employeeKey),$headers);
                   $e=$r['data']??$r;
                   $employeeCache[$employeeKey]=trim((string)($e['name']??trim((string)($e['firstName']??'').' '.(string)($e['lastName']??''))));
                }catch(Throwable $ignored){$employeeCache[$employeeKey]='';}
             }
             $name=$employeeCache[$employeeKey]??'';
             if(!$name)continue;
             // Expand per calendar date; avoid duplicate entries across records and requests.
             $rangeFrom=max($start,$periodStart);
             $last=min((new DateTimeImmutable($end))->modify('-1 day')->format('Y-m-d'),$periodEnd);
             for($d=new DateTimeImmutable($rangeFrom);$d->format('Y-m-d')<=$last;$d=$d->modify('+1 day')){
                $day=$d->format('Y-m-d');
                $dedup=$employeeKey.'|'.$day.'|'.$kind;
                if(isset($absenceSeen[$dedup]))continue;
                $absenceSeen[$dedup]=true;
                $absences[]=['employeeName'=>$name,'category'=>$categoriesByEmployee[$employeeKey]??'Øvrige','status'=>'approved','type'=>$kind,'startDate'=>$day,'endDate'=>$day];
             }
          }
       }
    }catch(Throwable $e){error_log('[JIC Planday absence] '.$e->getMessage());}

    // Match Punch Clock entries to shifts by Planday shift ID.
    // Return only in/out clock times, no geo / breaks / note / approvals.
    try{
      for($offset=0;$offset<1500;$offset+=50){
        $punchResponse=requestJson('https://openapi.planday.com/punchclock/v1.0/punchclockshifts?'.http_build_query(['from'=>$start,'to'=>$end,'limit'=>50,'offset'=>$offset]),$headers);
        $punchPage=$punchResponse['data']??[];
        if(!is_array($punchPage))break;
        foreach($punchPage as $p){
          if(!is_array($p))continue;
          $shiftId=(string)($p['shiftId']??'');
          if(!$shiftId || !isset($itemsByShiftId[$shiftId]))continue;
          $index=$itemsByShiftId[$shiftId];
          if(($items[$index]['status']??'')!=='filled')continue;
          foreach(['startDateTime'=>'punchIn','endDateTime'=>'punchOut'] as $field=>$outField){
             $value=(string)($p[$field]??'');
             // Leave formatting in frontend; no guesses if API omits clock timestamp.
             if($value && strtotime($value)!==false)$items[$index][$outField]=$value;
          }
        }
        if(count($punchPage)<50)break;
      }
    }catch(Throwable $e){error_log('[JIC Planday punchclock] '.$e->getMessage());}

    usort($items,fn($a,$b)=>strcmp($a['start'],$b['start']));
    output(200,['updatedAt'=>date(DATE_ATOM),'shifts'=>$items,'absences'=>$absences]);
}catch(Throwable $e){
    error_log('[JIC Planday] '.$e->getMessage());
    output(502,['error'=>'Planday-data kan ikke hentes. Kontrollér serverlog og API-konfiguration.']);
}
