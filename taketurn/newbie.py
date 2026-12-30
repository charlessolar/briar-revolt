from taketurn_host import rule, do, dist, nearest, toward, spot


@rule("Slowly notice and yank brass stakes", first=True, late=0.8)
def yank_stake_late(s):
    stake = nearest(s.player, s.stakes)
    if not stake:
        return None
    if dist(s.player, stake) > 55:
        return do.move(toward(s.player, stake))
    if not s.player.yanking:
        return do.move(0, 0), do.sprout()
    return do.move(0, 0)


@rule("Plant slowly on the nearest empty bed", late=0.6, miss=0.25)
def plant_nearest_slow(s):
    if s.stakes:
        return None
    if s.sap < 30:
        return None
    empty = [p for p in s.plots if p.unlocked and p.empty and p.craterTimer <= 0]
    if not empty:
        return None
    plot = nearest(s.player, empty)
    if dist(s.player, plot) > 55:
        return do.move(toward(s.player, plot))
    return do.move(0, 0), do.plant_thistle()


@rule("Wander near the middle of the box")
def wander_mid(s):
    mid = spot(565, 345)
    if dist(s.player, mid) > 30:
        return do.move(toward(s.player, mid))
    return do.move(0, 0)
