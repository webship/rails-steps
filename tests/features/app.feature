Feature: The web application as a whole
  As the app's maintainer
  I want its guards and its health in place
  So that a forged form is refused and a probe knows it is up

  Scenario: Its health check, and forms without their CSRF token
    Then the web application's health check should answer 200
    And the web application should refuse a "POST /session" without its CSRF token
    And the web application should refuse a "POST /passwords" without its CSRF token

  @development
  Scenario: Its error page for a missing record, in development
    Given the web application has a user "editor@example.com"
    And I am signed in to the web application as "editor@example.com"
    Then the web application should show its error page for a missing "note"
