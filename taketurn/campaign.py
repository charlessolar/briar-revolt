from taketurn_host import rule, do, dist, nearest, count_near, toward, away, spot

DAY_CONFIG = {
    1: {
        "order": ("p3", "p2", "p5", "p1", "p6", "t1", "p4"),
        "kinds": {"p2": "sap"},
        "runners": (spot(565, 235), spot(740, 345)),
        "home": spot(640, 325),
        "upgrade_after": 99,
    },
    2: {
        "order": ("p5", "p3", "p2", "p6", "p1", "p7", "t1", "p4"),
        "kinds": {"p5": "pod", "p2": "sap", "p6": "pod", "p7": "sap"},
        "runners": (spot(550, 225), spot(845, 315), spot(720, 320)),
        "home": spot(782, 315),
        "upgrade_after": 99,
    },
    3: {
        "order": ("u2", "l3", "u4", "l2", "u3", "l1", "u1", "l4", "t2", "t1"),
        "kinds": {"l3": "pod", "u4": "pod", "l2": "sap", "u3": "sap", "t2": "pod"},
        "runners": (spot(565, 225), spot(520, 385), spot(940, 355)),
        "home": spot(650, 340),
        "upgrade_after": 3,
    },
    4: {
        "order": ("u2", "l3", "u4", "l2", "u3", "l1", "u1", "l4", "t2", "t1"),
        "kinds": {
            "u2": "bramble",
            "l3": "pod",
            "u4": "pod",
            "l2": "sap",
            "l1": "bramble",
            "u1": "sap",
            "t2": "pod",
        },
        "runners": (spot(540, 195), spot(535, 375), spot(960, 355)),
        "home": spot(640, 335),
        "upgrade_after": 3,
    },
    5: {
        "order": ("a2", "b2", "a3", "b3", "c2", "c3", "a1", "b1", "t1", "t2", "c1"),
        "kinds": {
            "a2": "bramble",
            "b2": "pod",
            "a3": "pod",
            "b3": "bramble",
            "c2": "sap",
            "b1": "sap",
            "t1": "pod",
            "t2": "thistle",
        },
        "runners": (spot(545, 345), spot(545, 195), spot(545, 495), spot(805, 345)),
        "home": spot(610, 345),
        "upgrade_after": 4,
    },
    6: {
        "order": ("a2", "b2", "a3", "b3", "c2", "c3", "a1", "b1", "t1", "t2", "c1"),
        "kinds": {
            "a2": "bramble",
            "b2": "pod",
            "a3": "pod",
            "b3": "bramble",
            "c2": "sap",
            "b1": "sap",
            "t1": "pod",
            "t2": "thistle",
        },
        "runners": (spot(545, 345), spot(545, 195), spot(545, 495), spot(805, 345)),
        "home": spot(610, 345),
        "upgrade_after": 4,
    },
}

PLANT_COST = {"thistle": 30, "sap": 25, "pod": 45, "bramble": 40}
UPGRADE_COST = 40
GALE_RADIUS = 215
WIND_DRAFT_RANGE = 335


def cfg(s):
    return DAY_CONFIG.get(s.level, DAY_CONFIG[1])


def max_runners(s):
    return 3 if s.level >= 4 and s.level < 10 else 2


def permanent_towers(s):
    return [t for t in s.towers if t.kind != "nettle"]


def in_gale_reach(s, target):
    d = dist(s.player, target)
    if d <= GALE_RADIUS:
        return True
    wd = s.windDraft
    if wd and wd.active and d <= WIND_DRAFT_RANGE:
        dx = target.x - s.player.x
        dz = target.z - s.player.z
        return dx * wd.dirX + dz * wd.dirZ >= 0
    return False


def pick_plot(s):
    by_id = {p.id: p for p in s.plots if p.unlocked and p.empty and p.craterTimer <= 0}
    if not by_id:
        return None
    for pid in cfg(s)["order"]:
        if pid in by_id:
            return by_id[pid]
    return nearest(s.player, list(by_id.values()))


def choose_plant_kind(s, plot):
    unlocked = set(s.unlockedPlants)
    towers = permanent_towers(s)
    pod_count = sum(1 for t in towers if t.kind == "pod")
    has_roller = any(e.kind in ("roller", "pruner", "pruner_blade") for e in s.enemies)
    want = cfg(s)["kinds"].get(plot.id, "thistle")
    if has_roller and "pod" in unlocked and pod_count < (1 if s.level == 2 else 2):
        want = "pod"
    if want not in unlocked:
        want = "thistle"
    return want


def plant_action(kind):
    if kind == "sap":
        return do.plant_sap()
    if kind == "pod":
        return do.plant_pod()
    if kind == "bramble":
        return do.plant_bramble()
    return do.plant_thistle()


def pick_upgrade_target(s):
    if "upgrade" not in s.unlockedPlants or s.sap < UPGRADE_COST:
        return None
    towers = permanent_towers(s)
    if len(towers) < cfg(s)["upgrade_after"]:
        return None
    candidates = [t for t in towers if t.tier < 2 and not t.cloched]
    if not candidates:
        return None
    rank = {"pod": 0, "bramble": 1, "thistle": 2, "sap": 3}
    home = cfg(s)["home"]
    return min(candidates, key=lambda t: (rank.get(t.kind, 4), dist(t, home)))


def best_cluster(s):
    best = None
    best_n = 0
    for enemy in s.enemies:
        n = count_near(enemy, s.enemies, GALE_RADIUS)
        if n > best_n or (n == best_n and best and enemy.progress > best.progress):
            best_n = n
            best = enemy
    return best, best_n


def on_copper(s, target, pad=18):
    return any(dist(target, c) <= c.radius + pad for c in s.copperStrips)


def safe_from_rake(s, target):
    if not s.rakes:
        return True
    anchored = any(t.kind == "bramble" and dist(target, t) <= 150 for t in s.towers)
    if anchored:
        return True
    return not any(abs(target.z - r.aisleZ) <= 68 for r in s.rakes)


def pick_runner_spot(s):
    if not s.enemies:
        return None
    spots = list(cfg(s)["runners"])
    if s.level >= 10:
        lead = max(s.enemies, key=lambda e: e.progress)
        spots = [spot(lead.x, lead.z)]
    usable = []
    for sp in spots:
        if on_copper(s, sp, 12):
            continue
        if any(dist(r, sp) < 75 for r in s.runners):
            continue
        if not safe_from_rake(s, sp):
            continue
        usable.append(sp)
    if not usable:
        return None
    # Prefer spots with active enemies approaching and near a Bramble on Days 5-6
    def score(sp):
        near_foes = count_near(sp, s.enemies, 200)
        has_anchor = 1 if any(t.kind == "bramble" and dist(sp, t) <= 150 for t in s.towers) else 0
        return (near_foes, has_anchor, -dist(s.player, sp))

    return max(usable, key=score)


def hold_or_move(s, target, stop_dist, dash_dist=130):
    d = dist(s.player, target)
    if d > stop_dist:
        if s.player.canDash and d > dash_dist and not s.player.yanking and not s.player.cracking:
            return do.move(toward(s.player, target)), do.dash()
        return do.move(toward(s.player, target))
    return None


@rule("Bloom greenhouse with final Gale", first=True)
def finale_bloom(s):
    if s.finaleBloomReady:
        return do.gale()
    return None


@rule("Yank brass stakes before impact")
def yank_stake(s):
    if not s.stakes:
        return None
    stake = nearest(s.player, s.stakes) if s.player.yanking else min(s.stakes, key=lambda k: (k.timeLeft, dist(s.player, k)))
    move = hold_or_move(s, stake, 55, 130)
    if move:
        return move
    if not s.player.yanking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Shatter or crack glass cloches")
def handle_cloche(s):
    if not s.cloches or s.stakes:
        return None
    cloche = nearest(s.player, s.cloches)
    if s.player.galeReady and in_gale_reach(s, cloche):
        if count_near(cloche, s.enemies, 130) >= 1 or count_near(s.player, s.enemies, GALE_RADIUS) >= 1:
            return do.gale()
    move = hold_or_move(s, cloche, 55, 130)
    if move:
        return move
    if not s.player.cracking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Fire Gale into dense packs or boss")
def fire_gale(s):
    if not s.player.galeReady or not s.enemies:
        return None
    lead = max(s.enemies, key=lambda e: e.progress)
    in_reach = [e for e in s.enemies if in_gale_reach(s, e)]
    boss_hit = any(e.kind in ("pruner", "pruner_blade") for e in in_reach)
    urgent = lead.progress >= 0.52 and in_gale_reach(s, lead)
    cloche_hit = any(in_gale_reach(s, c) for c in s.cloches)
    if len(in_reach) >= 3 or urgent or boss_hit or (cloche_hit and len(in_reach) >= 1):
        return do.gale()
    if s.stakes or s.cloches:
        return None
    boss = next((e for e in s.enemies if e.kind in ("pruner", "pruner_blade")), None)
    cluster, count = best_cluster(s)
    if boss:
        return hold_or_move(s, boss, 120, 140)
    if cluster and (count >= 3 or lead.progress >= 0.52):
        target = lead if lead.progress >= 0.52 else cluster
        return hold_or_move(s, target, 120, 140)
    return None


@rule("Dodge tools closing in on Pip")
def dodge_tools(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking or s.player.invulnerable:
        return None
    threats = [e for e in s.enemies if e.kind != "sprayer"]
    foe = nearest(s.player, threats)
    if foe and dist(s.player, foe) < 38:
        if s.player.canDash and dist(s.player, foe) < 30:
            return do.move(away(s.player, foe)), do.dash()
        return do.move(away(s.player, foe))
    return None


@rule("Upgrade anchor beds to Tier 2")
def upgrade_bed(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    target = pick_upgrade_target(s)
    if not target:
        return None
    if dist(s.player, target) > 58:
        if s.player.canDash and dist(s.player, target) > 155 and s.sap >= UPGRADE_COST + 15:
            return do.move(toward(s.player, target)), do.dash()
        return do.move(toward(s.player, target))
    return do.move(0, 0), do.upgrade()


@rule("Plant day-matched weeds on bends")
def plant_bed(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    plot = pick_plot(s)
    if not plot:
        return None
    kind = choose_plant_kind(s, plot)
    cost = PLANT_COST[kind]
    if s.sap < cost:
        return None
    if dist(s.player, plot) > 58:
        if s.player.canDash and dist(s.player, plot) > 150 and s.sap >= cost + 12:
            return do.move(toward(s.player, plot)), do.dash()
        return do.move(toward(s.player, plot))
    return do.move(0, 0), plant_action(kind)


@rule("Strip copper tape to clear gravel")
def strip_copper(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking or not s.copperStrips:
        return None
    strip = nearest(s.player, s.copperStrips)
    if not strip:
        return None
    if len(permanent_towers(s)) < 2 and dist(s.player, strip) > 95:
        return None
    if dist(s.player, strip) > 55:
        return do.move(toward(s.player, strip))
    return do.move(0, 0), do.sprout()


@rule("Drop Briar Runners ahead of front")
def drop_runner(s):
    if s.stakes or s.cloches or s.player.yanking or s.player.cracking:
        return None
    if not s.player.canSprout or not s.enemies or len(s.runners) >= max_runners(s):
        return None
    if len(permanent_towers(s)) < 2 and s.sap < 42:
        return None
    goal_spot = pick_runner_spot(s)
    if not goal_spot:
        return None
    move = hold_or_move(s, goal_spot, 36, 125)
    if move:
        return move
    if on_copper(s, s.player, 6):
        return None
    if s.player.canDash:
        return do.move(0, 0), do.dash(), do.sprout()
    return do.move(0, 0), do.sprout()


@rule("Hold central bends between jobs")
def patrol_bends(s):
    home = cfg(s)["home"]
    if dist(s.player, home) > 28:
        return do.move(toward(s.player, home))
    return do.move(0, 0)
