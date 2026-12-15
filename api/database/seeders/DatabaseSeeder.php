<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Booking;
use App\Models\Branch;
use App\Models\Company;
use App\Models\Resource;
use App\Models\User;
use App\Models\Venue;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Demo guests only. Each entry: table index, start hour today, name.
        $this->seedTenant('Northwind Hospitality', 'northwind-demo-token', 'owner@northwind.test', [
            [0, 19, 'Layla Haddad'],
            [2, 13, 'Karim Mansour'],
            [2, 20, 'Sofia Marin'],
            [3, 21, 'Daniel Okafor'],
        ]);
        $this->seedTenant('Acme Reservations', 'acme-demo-token', 'owner@acme.test', [
            [0, 19, 'Hana Sato'],
            [1, 18, 'Tom Becker'],
        ]);
    }

    /**
     * @param  list<array{0: int, 1: int, 2: string}>  $bookings
     */
    private function seedTenant(string $companyName, string $token, string $ownerEmail, array $bookings): void
    {
        $company = Company::factory()->create([
            'name' => $companyName,
            'api_token' => $token,
        ]);

        User::factory()->create([
            'company_id' => $company->id,
            'name' => $companyName.' Owner',
            'email' => $ownerEmail,
        ]);

        $venue = Venue::factory()->for($company)->create(['name' => $companyName.' Downtown']);
        $branch = Branch::factory()->for($company)->for($venue)->create(['name' => 'Main Floor']);

        $resources = Resource::factory()
            ->for($company)
            ->for($branch)
            ->count(4)
            ->sequence(
                ['name' => 'Table 1', 'capacity' => 2],
                ['name' => 'Table 2', 'capacity' => 2],
                ['name' => 'Table 3', 'capacity' => 4],
                ['name' => 'Table 4', 'capacity' => 6],
            )
            ->create();

        foreach ($bookings as [$table, $hour, $guest]) {
            Booking::factory()
                ->for($company)
                ->for($branch)
                ->for($resources[$table], 'resource')
                ->forSlot(CarbonImmutable::today()->setTime($hour, 0))
                ->create(['customer_name' => $guest]);
        }
    }
}
