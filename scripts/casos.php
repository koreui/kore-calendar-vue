<?php
/**
 * Casos al azar resueltos por el kore-calendar original:
 *   php scripts/casos.php layout 1 160 > tests/fixtures/layout.json
 *   php scripts/casos.php views 1 600  > tests/fixtures/views.json   (y a fixtures/ del crate)
 */
require __DIR__.'/../../kore-calendar/vendor/autoload.php';

use KoreUi\Calendar\Availability\BusinessHours;
use KoreUi\Calendar\Events\CalendarEvent;
use KoreUi\Calendar\Events\EventNormalizer;
use KoreUi\Calendar\Layout\{EventOrder, LayoutOptions, ListLayout, MonthLayout, TimeGridLayout, TimelineLayout};
use KoreUi\Calendar\Resources\ResourceSet;
use KoreUi\Calendar\Time\{Marker, ViewOptions, ViewRange, WallClock, WeekRules};

Illuminate\Container\Container::setInstance(new class extends Illuminate\Container\Container
{
    public function getLocale(): string
    {
        return 'es';
    }
});

[, $what, $seed, $total] = $argv + [1 => 'layout', 2 => 1, 3 => 100];
mt_srand((int) $seed);
$chance = fn (int $percent) => mt_rand(1, 100) <= $percent;
$pick = fn (array $list) => $list[mt_rand(0, count($list) - 1)];
$range = fn ($r) => [(string) $r->start, (string) $r->end];
$some = function (array $list, int $min, int $max) { shuffle($list); $out = array_slice($list, 0, mt_rand($min, $max)); sort($out); return $out; };

$viewOptions = function () use ($chance, $some, $pick) {
    $numbering = $pick(['iso', 'iso', 'january']);
    return [
        'firstDay' => $numbering === 'january' ? 0 : mt_rand(0, 6),
        'numbering' => $numbering,
        'hiddenDays' => $chance(35) ? $some(range(0, 6), 1, 3) : [],
        'fixedWeeks' => $chance(50),
        'showNonCurrentDates' => $chance(70),
    ];
};
$build = fn (array $o) => new ViewOptions(new WeekRules($o['firstDay'], $o['numbering'] === 'iso' ? 4 : 6), $o['hiddenDays'], $o['fixedWeeks'], $o['showNonCurrentDates']);

$cases = [];
if ($what === 'views') {
    for ($i = 0; $i < $total; $i++) {
        $options = $viewOptions();
        $date = Marker::of(mt_rand(1950, 2100), mt_rand(1, 12), mt_rand(1, 31), mt_rand(0, 23), mt_rand(0, 59));
        $view = $pick(ViewRange::views());
        $r = ViewRange::for($view, $date, $build($options));
        $cases[] = ['view' => $view, 'date' => (string) $date, 'options' => $options,
            'current' => $range($r->current), 'render' => $range($r->render), 'active' => $range($r->active),
            'previous' => (string) $r->previous(), 'next' => (string) $r->next(),
            'days' => array_map(fn ($d) => $d->toDateString(), $r->days()),
            // El original solo acierta si la semana empieza en lunes: el número de una semana es el de su jueves.
            'week' => $options['numbering'] === 'iso' ? (int) gmdate('W', $build($options)->weekRules->startOfWeek($date)->addDays((4 - $options['firstDay'] + 7) % 7)->ts)
                : $build($options)->weekRules->weekNumber($date)];
    }
    echo json_encode($cases);
    return;
}

$titles = ['Daily', 'Comité', 'árbol', 'Zumba', 'Revisión 2', 'Revisión 10', 'Ñandú', 'copa'];
$normalizer = new EventNormalizer(new WallClock('UTC'));
for ($i = 0; $i < $total; $i++) {
    $vo = $viewOptions();
    $view = $pick(ViewRange::views());
    $r = ViewRange::for($view, Marker::of(2026, mt_rand(1, 12), mt_rand(1, 28)), $build($vo));
    $span = $r->render->seconds();

    $resources = [];
    $count = mt_rand(1, 5);
    for ($k = 0; $k < $count; $k++) {
        $resources[] = array_filter(['id' => "r$k", 'title' => $pick(['Sala', 'aula', 'Ático']).' '.mt_rand(1, 12),
            'parentId' => $k && $chance(30) ? 'r'.mt_rand(0, $k - 1) : null, 'group' => $i % 3 === 0 ? $pick(['A', 'B']) : null,
            'order' => $chance(25) ? mt_rand(1, 3) : null,
            'businessHours' => $chance(20) ? ['daysOfWeek' => $some(range(0, 6), 1, 5), 'startTime' => '08:00', 'endTime' => $pick(['14:00', '26:00'])] : null,
        ], fn ($v) => $v !== null);
    }

    $events = [];
    $n = mt_rand(0, $r->unit === 'month' ? 60 : 30);
    for ($k = 0; $k < $n; $k++) {
        $from = $r->render->start->addSeconds((int) (mt_rand(-10, 105) / 100 * $span))->ts;
        $from -= $from % 900;
        $allDay = $chance(35);
        $start = Marker::fromTimestamp($from);
        $end = $start->addSeconds($chance(80) ? $pick([300, 900, 1800, 3600, 5400, 7200, 14400]) : mt_rand(1, 30) * 21600);
        if ($allDay) [$start, $end] = [$start->startOfDay(), $start->startOfDay()->addDays($pick([1, 1, 1, 2, 3, 5, 9]))];
        $events[] = array_filter(['id' => "e$k", 'title' => $pick($titles),
            'start' => $allDay ? $start->toDateString() : (string) $start, 'end' => $chance(8) ? null : ($allDay ? $end->toDateString() : (string) $end),
            'allDay' => $allDay, 'resourceIds' => $some(array_column($resources, 'id'), 0, 2),
            'display' => $pick(['auto', 'auto', 'auto', 'auto', 'block', 'list-item', 'background', 'none']),
        ], fn ($v) => $v !== null);
    }

    $o = [
        'order' => $pick([EventOrder::DEFAULT, EventOrder::DEFAULT, 'title', '-start,id']),
        'strict' => $chance(30), 'slicing' => true, 'maxEvents' => $chance(35) ? mt_rand(0, 4) : null, 'maxRows' => $chance(45) ? mt_rand(1, 5) : null,
        'nextDayThreshold' => $chance(30) ? 21600 : 0, 'slotMin' => $chance(40) ? $pick([0, 7, 8]) * 3600 : 0,
        'slotMax' => $chance(40) ? $pick([18, 22, 26]) * 3600 : 86400, 'minSeconds' => $pick([900, 1800]), 'shortSeconds' => 1800,
        'maxStack' => $chance(30) ? mt_rand(1, 3) : null, 'overlap' => $chance(70), 'allDayMaxRows' => $chance(60) ? 5 : $pick([1, 2, 3, null]),
        'datesAboveResources' => $chance(40), 'slotSeconds' => $pick([900, 1800, 3600]), 'timelineSlot' => $r->unit === 'day' ? 3600 : $pick([86400, 86400, 21600]),
        'hours' => $chance(50) ? $pick([true, ['daysOfWeek' => [1, 3, 6], 'startTime' => '09:30', 'endTime' => '26:00'],
            [['daysOfWeek' => [1, 2, 3, 4], 'startTime' => '08:00', 'endTime' => '13:00'], ['daysOfWeek' => [1, 2, 3, 4], 'startTime' => '12:00', 'endTime' => '18:00']]]) : false,
    ];
    $now = $r->render->start->addSeconds((int) (mt_rand(-20, 120) / 100 * $span));
    $instances = array_map(fn ($e) => $normalizer->normalize(CalendarEvent::fromArray($e)), $events);
    $set = new ResourceSet($resources);
    $layout = new LayoutOptions(order: new EventOrder($o['order'], 'es'), orderStrict: $o['strict'], maxEvents: $o['maxEvents'], maxEventRows: $o['maxRows'],
        nextDayThreshold: $o['nextDayThreshold'], slotMin: $o['slotMin'], slotMax: $o['slotMax'], eventMinSeconds: $o['minSeconds'],
        eventShortSeconds: $o['shortSeconds'], maxStack: $o['maxStack'], slotEventOverlap: $o['overlap'], allDayMaxEventRows: $o['allDayMaxRows']);
    $hours = BusinessHours::from($o['hours']);
    $ids = fn (array $list) => array_map(fn ($x) => $x->event->id, $list);
    $slice = fn ($s) => [$s['instance']->event->id, $s['colStart'], $s['colEnd'], $s['row'], $s['isStart'], $s['isEnd']];

    if ($view === 'month') {
        $m = MonthLayout::build($r, $instances, $now, $layout, $vo['firstDay'] === 1 || $vo['numbering'] === 'january' ? $build($vo)->weekRules : null, $hours);
        $expected = array_map(fn ($row) => [
            'rowCount' => $row['rowCount'], 'week' => $row['weekNumber'],
            'slices' => array_map(fn ($s) => [...$slice($s), $s['isSlice'], $s['display'] === 'list-item' ? 'dot' : 'bar'], $row['slices']),
            'cells' => array_map(fn ($c) => [$c['date']->toDateString(), $c['isToday'], $c['isPast'], $c['isOther'], $c['isDisabled'], $c['isNonBusiness'], $c['hiddenCount'], $ids($c['popover'])], $row['days']),
        ], $m->rows);
    } elseif ($view === 'list') {
        $expected = array_map(fn ($d) => [$d['date']->toDateString(), $d['isToday'], array_map(fn ($x) => [$x['instance']->event->id, $x['kind']], $d['items'])],
            ListLayout::build($r, $instances, $now, $layout)->days);
    } elseif (str_starts_with($view, 'timeline')) {
        $t = TimelineLayout::build($r, $instances, $now, $layout, $set, $o['timelineSlot'], null, null, $hours);
        $expected = ['slots' => count($t->slots), 'now' => $t->nowLeft, 'rows' => array_map(fn ($row) => $row['type'] === 'group' ? [$row['key'], $row['count']] : [
            $row['key'], $row['depth'], $row['levels'],
            array_map(fn ($e) => [$e['instance']->event->id, $e['left'], $e['width'], $e['level'], $e['isStart'], $e['isEnd']], $row['events']),
            array_map(fn ($h) => [$h['left'], $h['width']], $row['offHours']),
        ], $t->rows)];
    } else {
        $g = TimeGridLayout::build($r, $instances, $now, $layout, str_starts_with($view, 'resource') ? $set : null, $o['datesAboveResources'], $o['slotSeconds'], $hours);
        $expected = [
            'now' => [$g->nowTop, $g->nowColumn], 'slots' => count($g->slots),
            'allDay' => [$g->allDay['rowCount'], array_map($slice, $g->allDay['slices']), array_map(fn ($c) => [$c['hiddenCount'], $ids($c['popover'])], $g->allDay['cells'])],
            'columns' => array_map(fn ($c, $lane, $h) => [
                $c['date']->toDateString(), $c['resource']?->id, $c['isToday'],
                array_map(fn ($e) => [$e['instance']->event->id, $e['top'], $e['height'], $e['left'], $e['right'], $e['zIndex'] - 1, $e['marginEnd'], $e['isShort']], $lane['events']),
                array_map(fn ($x) => [$x['top'], $x['height'], $ids($x['instances'])], $lane['hidden']),
                array_map(fn ($x) => [$x['top'], $x['height']], $h['off']),
            ], $g->columns, $g->lanes, $g->hours),
        ];
    }
    $cases[] = ['view' => $view, 'date' => (string) $r->date, 'viewOptions' => $vo, 'now' => (string) $now, 'options' => $o,
        'resources' => $resources, 'events' => $events, 'expected' => $expected];
}
echo json_encode($cases, JSON_UNESCAPED_UNICODE);
