from taketurn_host import rule, do, dist, nearest, count_near, toward, away, spot

PLOT_ORDER = ("p3", "p2", "p5", "p1", "p6", "t1", "p4")
SAP_PLOTS = ("p2",)
RUNNER_SPOTS = (spot(565, 235), spot(740, 345))


def pick_plot(s):
    by_id = {p.id: p for p in s.plots if p.unlocked and p.empty and p.craterTimer <= 0}
    for pid in PLOT_ORDER:
        if pid in by_id:
            return by_id[pid]
    if by_id:
        return nearest(s.player, list(by_id.values()))
    return None


def best_cluster(s):
    best = None
    best_n = 0
    for enemy in s.enemies:
        n = count_near(enemy, s.enemies, 215)
        if n > best_n or (n == best_n and best and enemy.progress > best.progress):
            best_n = n
            best = enemy
    return best, best_n


@rule("Yank brass stakes before the trowel lands", first=True, late=0.25)
def yank_stake(s):
    stake = nearest(s.player, s.stakes)
    if not stake:
        return None
    if dist(s.player, stake) > 55:
        if s.player.canDash and dist(s.player, stake) > 130:
            return do.move(toward(s.player, stake)), do.dash()
        return do.move(toward(s.player, stake))
    if not s.player.yanking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Fire Puffball Gale into tight tool packs", late=0.25)
def fire_gale(s):
    if not s.player.galeReady or not s.enemies:
        return None
    lead = max(s.enemies, key=lambda e: e.progress)
    urgent = lead.progress >= 0.58 and dist(s.player, lead) <= 215
    if count_near(s.player, s.enemies, 215) >= 3 or urgent:
        return do.gale()
    if s.stakes:
        return None
    cluster, count = best_cluster(s)
    if cluster and (count >= 3 or lead.progress >= 0.52):
        target = lead if lead.progress >= 0.52 else cluster
        if s.player.canDash and dist(s.player, target) > 130:
            return do.move(toward(s.player, target)), do.dash()
        return do.move(toward(s.player, target))
    return None


@rule("Dodge shears that close in on Pip", late=0.25)
def dodge_shears(s):
    if s.stakes or s.player.yanking or s.player.invulnerable:
        return None
    foe = nearest(s.player, s.enemies)
    if foe and dist(s.player, foe) < 42:
        if s.player.canDash and dist(s.player, foe) < 32:
            return do.move(away(s.player, foe)), do.dash()
        return do.move(away(s.player, foe))
    return None


@rule("Plant beds along the tight bends", late=0.25)
def plant_bed(s):
    if s.stakes:
        return None
    plot = pick_plot(s)
    if not plot:
        return None
    want_sap = plot.id in SAP_PLOTS
    cost = 25 if want_sap else 30
    if s.sap < cost:
        return None
    if dist(s.player, plot) > 58:
        if s.player.canDash and dist(s.player, plot) > 150 and s.sap >= cost + 12:
            return do.move(toward(s.player, plot)), do.dash()
        return do.move(toward(s.player, plot))
    if want_sap:
        return do.move(0, 0), do.plant_sap()
    return do.move(0, 0), do.plant_thistle()


@rule("Dash onto gravel to drop Briar Runners", late=0.25)
def drop_runner(s):
    if s.stakes or s.player.yanking:
        return None
    if not s.player.canSprout or not s.enemies or len(s.runners) >= 2:
        return None
    if len(s.towers) < 2 and s.sap < 42:
        return None
    goal_spot = None
    for sp in RUNNER_SPOTS:
        if not any(dist(r, sp) < 75 for r in s.runners):
            goal_spot = sp
            break
    if not goal_spot:
        return None
    if dist(s.player, goal_spot) > 36:
        if s.player.canDash and dist(s.player, goal_spot) > 120:
            return do.move(toward(s.player, goal_spot)), do.dash()
        return do.move(toward(s.player, goal_spot))
    if s.player.canDash:
        return do.move(0, 0), do.dash(), do.sprout()
    return do.move(0, 0), do.sprout()


@rule("Wait near the middle bend between jobs", late=0.25)
def patrol_bends(s):
    mid = spot(640, 325)
    if dist(s.player, mid) > 28:
        return do.move(toward(s.player, mid))
    return do.move(0, 0)
