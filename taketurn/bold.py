from taketurn_host import rule, do, dist, nearest, count_near, toward, away, spot

DAY_ORDER = {
    1: ("p3", "p5", "p1", "p2", "p6", "t1", "p4"),
    2: ("p5", "p3", "p6", "p1", "p2", "p7", "t1", "p4"),
    3: ("u2", "l3", "u4", "l2", "u3", "l1", "u1", "l4", "t2", "t1"),
    4: ("u2", "l3", "u4", "l2", "u3", "l1", "u1", "l4", "t2", "t1"),
    5: ("b2", "a2", "a3", "b3", "c2", "c3", "a1", "b1", "t1", "t2", "c1"),
    6: ("b2", "a2", "a3", "b3", "c2", "c3", "a1", "b1", "t1", "t2", "c1"),
}

DAY_RUNNERS = {
    1: (spot(390, 300), spot(565, 235), spot(740, 345)),
    2: (spot(550, 225), spot(845, 315), spot(720, 320)),
    3: (spot(565, 225), spot(520, 385), spot(940, 355)),
    4: (spot(540, 195), spot(535, 375), spot(960, 355)),
    5: (spot(545, 345), spot(545, 195), spot(545, 495)),
    6: (spot(545, 345), spot(545, 195), spot(545, 495)),
}

PLANT_COST = {"thistle": 30, "sap": 25, "pod": 45, "bramble": 40}
UPGRADE_COST = 40
CLOSE_CALL_TRIGGER = 1.38
GALE_RADIUS = 215


def max_runners(s):
    return 3 if s.level >= 4 and s.level < 10 else 2


def permanent_towers(s):
    return [t for t in s.towers if t.kind != "nettle"]


def dash_to(s, target, stop_dist, dash_dist=95):
    d = dist(s.player, target)
    if d > stop_dist:
        if s.player.canDash and d > dash_dist and not s.player.yanking and not s.player.cracking:
            return do.move(toward(s.player, target)), do.dash()
        return do.move(toward(s.player, target))
    return None


def on_copper(s, target, pad=12):
    return any(dist(target, c) <= c.radius + pad for c in s.copperStrips)


def choose_bold_kind(s, plot):
    unlocked = set(s.unlockedPlants)
    towers = permanent_towers(s)
    if "bramble" in unlocked and plot.id in ("u2", "a2", "b3"):
        return "bramble"
    if "pod" in unlocked:
        if s.level >= 2 and sum(1 for t in towers if t.kind == "pod") < 2:
            return "pod"
        if plot.id in ("p5", "l3", "u4", "b2", "a3"):
            return "pod"
    return "thistle"


def plant_action(kind):
    if kind == "sap":
        return do.plant_sap()
    if kind == "pod":
        return do.plant_pod()
    if kind == "bramble":
        return do.plant_bramble()
    return do.plant_thistle()


def pick_plot(s):
    by_id = {p.id: p for p in s.plots if p.unlocked and p.empty and p.craterTimer <= 0}
    if not by_id:
        return None
    for pid in DAY_ORDER.get(s.level, DAY_ORDER[1]):
        if pid in by_id:
            return by_id[pid]
    return nearest(s.player, list(by_id.values()))


def pick_runner_spot(s):
    if not s.enemies:
        return None
    lead = max(s.enemies, key=lambda e: e.progress)
    spots = list(DAY_RUNNERS.get(s.level, DAY_RUNNERS[1]))
    if s.level >= 10:
        spots = [spot(lead.x, lead.z)]
    candidates = [
        sp for sp in spots
        if not on_copper(s, sp, 10) and not any(dist(r, sp) < 68 for r in s.runners)
    ]
    if not candidates:
        return None
    return min(candidates, key=lambda sp: dist(sp, lead))


@rule("Bloom greenhouse with final Gale", first=True)
def finale_bloom(s):
    if s.finaleBloomReady:
        return do.gale()
    return None


@rule("Dash in for Close-Call stake yanks")
def close_call_yank(s):
    if not s.stakes:
        return None
    stake = nearest(s.player, s.stakes) if s.player.yanking else min(s.stakes, key=lambda k: (k.timeLeft, dist(s.player, k)))
    move = dash_to(s, stake, 48, 90)
    if move:
        return move
    if s.player.yanking:
        return do.move(0, 0)
    if stake.timeLeft <= CLOSE_CALL_TRIGGER:
        return do.move(0, 0), do.sprout()
    # Hover on top of the stake to farm Close-Call bonus (< 1.4s)
    return do.move(0, 0)


@rule("Charge Gale into packs or cloches")
def charge_gale(s):
    if not s.player.galeReady or not s.enemies:
        return None
    near_foes = count_near(s.player, s.enemies, GALE_RADIUS)
    near_cloche = any(dist(s.player, c) <= GALE_RADIUS for c in s.cloches)
    near_priority = any(e.kind in ("roller", "sprayer", "pruner", "pruner_blade") and dist(s.player, e) <= GALE_RADIUS for e in s.enemies)
    if near_foes >= 2 or near_cloche or near_priority:
        return do.gale()
    if s.stakes and any(k.timeLeft <= CLOSE_CALL_TRIGGER + 0.5 for k in s.stakes):
        return None
    lead = max(s.enemies, key=lambda e: e.progress)
    return dash_to(s, lead, 100, 90)


@rule("Dash to crack glass cloches fast")
def rush_cloche(s):
    if not s.cloches or s.stakes:
        return None
    cloche = nearest(s.player, s.cloches)
    move = dash_to(s, cloche, 55, 95)
    if move:
        return move
    if not s.player.cracking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Dash to drop wide Briar Runners")
def rush_runner(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    if not s.player.canSprout or not s.enemies or len(s.runners) >= max_runners(s):
        return None
    goal_spot = pick_runner_spot(s)
    if not goal_spot:
        return None
    move = dash_to(s, goal_spot, 36, 95)
    if move:
        return move
    if on_copper(s, s.player, 6):
        return None
    if s.player.canDash:
        return do.move(0, 0), do.dash(), do.sprout()
    return do.move(0, 0), do.sprout()


@rule("Dash to strip copper tape fast")
def rush_copper(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking or not s.copperStrips:
        return None
    strip = nearest(s.player, s.copperStrips)
    move = dash_to(s, strip, 55, 95)
    if move:
        return move
    return do.move(0, 0), do.sprout()


@rule("Dodge only last-second snips")
def tight_dodge(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking or s.player.invulnerable:
        return None
    threats = [e for e in s.enemies if e.kind != "sprayer"]
    foe = nearest(s.player, threats)
    if foe and dist(s.player, foe) < 28:
        if s.player.canDash:
            return do.move(away(s.player, foe)), do.dash()
        return do.move(away(s.player, foe))
    return None


@rule("Upgrade anchor beds early")
def upgrade_early(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    if "upgrade" not in s.unlockedPlants or s.sap < UPGRADE_COST:
        return None
    towers = permanent_towers(s)
    if len(towers) < 2:
        return None
    candidates = [t for t in towers if t.tier < 2 and not t.cloched]
    if not candidates:
        return None
    target = min(candidates, key=lambda t: (0 if t.kind in ("pod", "bramble") else 1, dist(s.player, t)))
    move = dash_to(s, target, 58, 105)
    if move:
        return move
    return do.move(0, 0), do.upgrade()


@rule("Dash to plant aggressive beds")
def plant_aggressive(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    plot = pick_plot(s)
    if not plot:
        return None
    kind = choose_bold_kind(s, plot)
    cost = PLANT_COST[kind]
    if s.sap < cost:
        return None
    move = dash_to(s, plot, 58, 105)
    if move:
        return move
    return do.move(0, 0), plant_action(kind)


@rule("Shadow the lead tool on gravel")
def shadow_lead(s):
    if s.enemies:
        lead = max(s.enemies, key=lambda e: e.progress)
        move = dash_to(s, lead, 70, 125)
        if move:
            return move
    mid = spot(610, 345)
    if dist(s.player, mid) > 36:
        return do.move(toward(s.player, mid))
    return do.move(0, 0)
