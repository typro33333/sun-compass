package main

import (
	"context"
	"math"
)

func minus3(a, b [3]float64) [3]float64 { return [3]float64{a[0] - b[0], a[1] - b[1], a[2] - b[2]} }
func cross3(a, b [3]float64) [3]float64 {
	return [3]float64{a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]}
}
func dot3(a, b [3]float64) float64 { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2] }

// Six half-spaces enclose the zero-thickness convex module in house coordinates.
func (s ExposureScene) modulePlanes() [][][4]float64 {
	sin, cos := math.Sincos(-s.House * radians)
	result := make([][][4]float64, len(s.Panels))
	for i, face := range s.Panels {
		for k, p := range face {
			face[k] = houseLocal(p, cos, sin)
		}
		normal := cross3(minus3(face[1], face[0]), minus3(face[3], face[0]))
		if dot3(normal, normal) < 1e-12 {
			continue
		}
		plane := func(n, p [3]float64) [4]float64 { return [4]float64{n[0], n[1], n[2], dot3(n, p)} }
		result[i] = append(result[i], plane(normal, face[0]), plane([3]float64{-normal[0], -normal[1], -normal[2]}, face[0]))
		for j, p := range face {
			result[i] = append(result[i], plane(cross3(minus3(face[(j+1)%4], p), normal), p))
		}
	}
	return result
}
func (s *ExposureScene) prepareVisibility(ctx context.Context) error {
	if !s.GeometryShading || s.sky != nil {
		return nil
	}
	s.moduleBlockers = s.modulePlanes()
	s.sky = make([]float64, len(s.Panels))
	var total float64
	// Equal solid-angle bins in azimuth and sine of altitude, cosine-weighted on the panel.
	const rings, sectors = 6, 16
	for ring := 0; ring < rings; ring++ {
		altitude := math.Asin((float64(ring)+.5)/rings) / radians
		for sector := 0; sector < sectors; sector++ {
			e, err := s.expose(ctx, SunPosition{Altitude: altitude, Azimuth: (float64(sector) + .5*float64(ring%2)) * (360.0 / sectors)}, 2, false)
			if err != nil {
				return err
			}
			total += e.Incidence
			for i, p := range e.Panels {
				s.sky[i] += e.Incidence * p.LitFraction
			}
		}
	}
	for i := range s.sky {
		s.sky[i] /= total
	}
	return nil
}
