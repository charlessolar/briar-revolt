from taketurn_host import rule, do, dist, nearest, count_near, toward, away, spot

DAY_PLOTS = {
    1: ("p2", "p3", "p1", "p5", "p6", "p4", "t1"),
    2: ("p2", "p3", "p5", "p6", "p1", "p7", "p4", "t1"),
    3: ("u2", "l2", "u3", "l3", "u4", "l1", "u1", "l4", "t1", "t2"),
    4: ("u2", "l2", "u3", "l3", "u4", "l1", "u1", "l4", "t1", "t2"),
    5: ("a2", "b2", "a1", "b1", "a3", "b3", "c2", "c3", "c1", "t1", "t2"),
    6: ("a2", "b2", "a1", "b1", "a3", "b3", "c2", "c3", "c1", "t1", "t2"),
}

DAY_HOME = {
    1: spot(640, 325),
    2: spot(720, 315),
    3: spot(640, 335),
    4: spot(640, 335),
    5: spot(610, 345),
    6: spot(610, 345),
}

SAP_PREF = {
    1: ("p2", "p3"),
    2: ("p2", "p7"),
    3: ("u3", "l2"),
    4: ("u2", "l2"),
    5: ("a1", "b2", "c2"),
    6: ("a1", "b2", "c2"),
}

BRAMBLE_PREF = {4: ("l1",), 5: ("a2", "b3"), 6: ("a2", "b3")}
POD_PREF = {2: ("p5", "p6"), 3: ("l3", "u4"), 4: ("l3", "u4"), 5: ("a3", "b2"), 6: ("a3", "b2")}
PLANT_COST = {"thistle": 30, "sap": 25, "pod": 45, "bramble": 40}
UPGRADE_COST = 40


def permanent_towers(s):
    return [t for t in s.towers if t.kind != "nettle"]


def empty_plots(s):
    return [p for p in s.plots if p.unlocked and p.empty and p.craterTimer <= 0]


def pick_safe_plot(s):
    by_id = {p.id: p for p in empty_plots(s)}
    if not by_id:
        return None
    for pid in DAY_PLOTS.get(s.level, DAY_PLOTS[1]):
        if pid in by_id:
            return by_id[pid]
    return nearest(s.player, list(by_id.values()))


def choose_careful_kind(s, plot):
    unlocked = set(s.unlockedPlants)
    towers = permanent_towers(s)
    sap_count = sum(1 for t in towers if t.kind == "sap")
    if plot.id in SAP_PREF.get(s.level, ()) and sap_count < 2:
        return "sap"
    if plot.id in BRAMBLE_PREF.get(s.level, ()) and "bramble" in unlocked:
        return "bramble"
    if plot.id in POD_PREF.get(s.level, ()) and "pod" in unlocked:
        return "pod"
    if any(e.kind in ("roller", "pruner", "pruner_blade") for e in s.enemies) and "pod" in unlocked:
        if sum(1 for t in towers if t.kind == "pod") < 1:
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


def walk_to(s, target, stop_dist, panic_dash=False):
    d = dist(s.player, target)
    if d > stop_dist:
        if panic_dash and s.player.canDash and d > 190 and not s.player.yanking and not s.player.cracking:
            return do.move(toward(s.player, target)), do.dash()
        return do.move(toward(s.player, target))
    return None


@rule("Bloom greenhouse with final Gale", first=True)
def finale_bloom(s):
    if s.finaleBloomReady:
        return do.gale()
    return None


@rule("Yank brass stakes safely right away")
def yank_stake_early(s):
    if not s.stakes:
        return None
    stake = nearest(s.player, s.stakes) if s.player.yanking else min(s.stakes, key=lambda k: (k.timeLeft, dist(s.player, k)))
    move = walk_to(s, stake, 60, panic_dash=stake.timeLeft < 1.35)
    if move:
        return move
    if not s.player.yanking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Crack glass cloches when safe")
def crack_cloche(s):
    if not s.cloches or s.stakes:
        return None
    cloche = nearest(s.player, s.cloches)
    move = walk_to(s, cloche, 60, panic_dash=False)
    if move:
        return move
    if not s.player.cracking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Keep wide distance from tools")
def keep_distance(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking or s.player.invulnerable:
        return None
    threats = [e for e in s.enemies if e.kind != "sprayer"]
    foe = nearest(s.player, threats)
    if foe and dist(s.player, foe) < 64:
        return do.move(away(s.player, foe))
    return None


@rule("Fill every bed with safe defenses")
def plant_full_coverage(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    plot = pick_safe_plot(s)
    if not plot:
        return None
    kind = choose_careful_kind(s, plot)
    cost = PLANT_COST[kind]
    if s.sap < cost:
        return None
    move = walk_to(s, plot, 60, panic_dash=False)
    if move:
        return move
    return do.move(0, 0), plant_action(kind)


@rule("Upgrade beds once field is full")
def upgrade_after_full(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    if "upgrade" not in s.unlockedPlants or s.sap < UPGRADE_COST + 10:
        return None
    if len(empty_plots(s)) > 1 and len(permanent_towers(s)) < 6:
        return None
    candidates = [t for t in permanent_towers(s) if t.tier < 2 and not t.cloched]
    if not candidates:
        return None
    target = nearest(s.player, candidates)
    move = walk_to(s, target, 60, panic_dash=False)
    if move:
        return move
    return do.move(0, 0), do.upgrade()


@rule("Save Gale for packs near Pip")
def safe_gale(s):
    if not s.player.galeReady or not s.enemies:
        return None
    lead = max(s.enemies, key=lambda e: e.progress)
    near_pack = count_near(s.player, s.enemies, 215)
    if near_pack >= 3 or (lead.progress >= 0.48 and dist(s.player, lead) <= 215):
        return do.gale()
    return None


@rule("Strip nearby copper tape safely")
def strip_copper_safe(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking or not s.copperStrips:
        return None
    strip = nearest(s.player, s.copperStrips)
    if not strip or dist(s.player, strip) > 140:
        return None
    foe = nearest(s.player, [e for e in s.enemies if e.kind != "sprayer"])
    if foe and dist(strip, foe) < 70:
        return None
    move = walk_to(s, strip, 55, panic_dash=False)
    if move:
        return move
    return do.move(0, 0), do.sprout()


@rule("Drop Briar Runners only when safe")
def drop_runner_safe(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    if not s.player.canSprout or not s.enemies or len(s.runners) >= 1:
        return None
    if len(permanent_towers(s)) < 4 or s.sap < 55:
        return None
    if not s.player.onRoad:
        return None
    if any(dist(s.player, c) <= c.radius + 10 for c in s.copperStrips):
        return None
    foe = nearest(s.player, s.enemies)
    if foe and dist(s.player, foe) < 65:
        return None
    if any(dist(r, s.player) < 90 for r in s.runners):
        return None
    return do.move(0, 0), do.sprout()


@rule("Guard near planted beds calmly")
def wait_by_beds(s):
    home = DAY_HOME.get(s.level, DAY_HOME[1])
    towers = permanent_towers(s)
    anchor = nearest(home, towers) if towers else home
    if anchor and dist(s.player, anchor) > 75:
        return do.move(toward(s.player, anchor))
    return do.move(0, 0)
